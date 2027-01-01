// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import manifest from '../../package.json' with { type: 'json' }
import { isRecord, clientVersion } from '../voice-contract.ts'
import { deviceStatus, parseArguments, McpRegistry } from './registry.ts'
import type { AudioFormat } from '../device/session.ts'

const legacy = '2024-11-05',
  modern = '2026-07-28'
const key = 'io.modelcontextprotocol/'
const versions = [modern, legacy]
const info = { name: manifest.name, version: clientVersion }
const turnLimit = 12
type Id = string | number

export type McpEvent = { type: 'catalog'; count: number }
export class DeviceMcp {
  #write: (data: string) => void
  #emit: (event: McpEvent) => void
  #id: string
  #registry: McpRegistry
  #format: AudioFormat
  #listed = new Map<string, AbortSignal>()
  #pending = new Map<Id, AbortController>()
  #used = new Set<string>()
  #seen = new Set<Id>()
  #open = false
  #listening = false
  #closed = false
  constructor(
    id: string,
    registry: McpRegistry,
    format: AudioFormat,
    write: (data: string) => void,
    emit: (event: McpEvent) => void,
  ) {
    this.#id = id
    this.#registry = registry
    this.#format = format
    this.#write = write
    this.#emit = emit
  }
  listen() {
    this.end()
    this.#listening = true
    this.#used.clear()
  }
  finish() {
    this.#open = this.#listening
    this.#listening = false
  }
  end() {
    this.#listening = this.#open = false
    for (const controller of this.#pending.values()) controller.abort()
  }
  close() {
    this.#closed = true
    this.end()
    this.#listed.clear()
    this.#seen.clear()
  }
  #send(id: Id | null, packet: object) {
    if (!this.#closed)
      this.#write(
        JSON.stringify({ session_id: this.#id, type: 'mcp', payload: { jsonrpc: '2.0', id, ...packet } }),
      )
  }
  #error(id: Id | null, code: number, message: string, data?: object) {
    this.#send(id, { error: { code, message, ...(data ? { data } : {}) } })
  }
  #ok(id: Id, newer: boolean, result: object, cache = false) {
    this.#send(id, {
      result: newer
        ? {
            ...result,
            resultType: 'complete',
            _meta: { [key + 'serverInfo']: info },
            ...(cache ? { ttlMs: 60000, cacheScope: 'private' } : {}),
          }
        : result,
    })
  }

  #result(id: Id, newer: boolean, text: string, isError = false) {
    this.#ok(id, newer, { content: [{ type: 'text', text }], isError })
  }
  receive(message: Record<string, unknown>) {
    if (this.#closed || (message.session_id != null && message.session_id !== this.#id)) return
    const p = message.payload
    if (!isRecord(p)) return this.#error(null, -32600, 'Invalid Request')
    const { id, method } = p
    if (id === undefined) {
      if (p.jsonrpc === '2.0' && method === 'notifications/cancelled' && isRecord(p.params)) {
        const request = p.params.requestId
        if (typeof request === 'string' || typeof request === 'number') this.#pending.get(request)?.abort()
      }
      return
    }
    if (
      !(
        (typeof id === 'string' && id.length <= 128) ||
        (typeof id === 'number' && Number.isSafeInteger(id))
      ) ||
      p.jsonrpc !== '2.0' ||
      typeof method !== 'string'
    )
      return this.#error(null, -32600, 'Invalid Request')
    const invalid = () => this.#error(id, -32602, 'Invalid params')
    const params = p.params === undefined ? {} : p.params
    if (!isRecord(params)) return invalid()
    const meta = params._meta
    if (meta !== undefined && !isRecord(meta)) return invalid()
    const version = meta?.[key + 'protocolVersion']
    const newer =
      method === 'server/discover' ||
      version !== undefined ||
      meta?.[key + 'clientCapabilities'] !== undefined ||
      meta?.[key + 'clientInfo'] !== undefined
    if (newer) {
      if (typeof version !== 'string' || version.length > 40) return invalid()
      if (version !== modern)
        return this.#error(id, -32022, 'Unsupported protocol version', {
          supported: versions,
          requested: version,
        })
      const client = meta?.[key + 'clientInfo']
      if (
        !isRecord(meta?.[key + 'clientCapabilities']) ||
        (client !== undefined &&
          (!isRecord(client) || typeof client.name !== 'string' || typeof client.version !== 'string'))
      )
        return invalid()
    }
    if (method === 'initialize' && !newer)
      return this.#ok(id, false, { protocolVersion: legacy, serverInfo: info, capabilities: { tools: {} } })
    if (method === 'server/discover')
      return this.#ok(id, true, { supportedVersions: versions, capabilities: { tools: {} } }, true)
    if (method === 'ping') return this.#ok(id, newer, {})
    if (method === 'tools/list') {
      if (
        (params.cursor !== undefined && params.cursor !== '') ||
        (params.withUserTools !== undefined && typeof params.withUserTools !== 'boolean')
      )
        return invalid()

      const tools = this.#registry.list()
      this.#listed.clear()
      for (const tool of tools) this.#listed.set(tool.name, this.#registry.get(tool.name)!.lifetime.signal)
      tools.unshift(deviceStatus)
      this.#ok(id, newer, { tools })
      this.#emit({ type: 'catalog', count: tools.length })
      return
    }
    if (method !== 'tools/call') return this.#error(id, -32601, 'Method not found')
    const { name, arguments: args = {} } = params
    if (typeof name !== 'string' || this.#pending.has(id)) return invalid()
    if (name === deviceStatus.name) {
      if (!parseArguments(deviceStatus, args)) return invalid()
      const { sampleRate, frameMs } = this.#format
      return this.#result(id, newer, JSON.stringify({ connected: true, audio: { sampleRate, frameMs } }))
    }
    const entry = this.#registry.get(name)
    if (!entry || this.#listed.get(name) !== entry.lifetime.signal) return invalid()
    const values = parseArguments(entry.tool, args)
    if (!values) return invalid()
    // Only the built-in read-only report has separate scopes. Each category
    // can be queried once. Tool IDs, lifetime and per-turn limits still apply.
    const useKey = entry.reportScopes
      ? name +
        '#' +
        (values.scope === 'all' || values.scope === 'workspace'
          ? 'counts'
          : values.scope === 'summary' || values.scope === 'latest'
            ? 'summary'
            : 'receipt')
      : name
    if (
      !this.#open ||
      this.#seen.has(id) ||
      this.#seen.size >= 256 ||
      this.#used.has(useKey) ||
      this.#used.size >= turnLimit
    )
      return this.#error(id, -32602, 'Inactive or duplicate request')
    this.#seen.add(id)
    this.#used.add(useKey)
    const cancel = new AbortController()
    const signal = AbortSignal.any([cancel.signal, entry.lifetime.signal])
    this.#pending.set(id, cancel)
    const timeout = setTimeout(() => cancel.abort(), 5000).unref()
    const settle = (value?: unknown) => {
      if (this.#pending.get(id) !== cancel) return
      this.#pending.delete(id)
      clearTimeout(timeout)
      signal.removeEventListener('abort', stop)
      try {
        if (
          typeof value === 'string' &&
          value.trim() &&
          value.length <= 2048 &&
          !signal.aborted &&
          !this.#closed
        ) {
          this.#result(id, newer, value)
          entry.sent?.(signal)
        } else this.#result(id, newer, 'Tool unavailable', true)
      } catch {
        this.close()
      }
    }
    const stop = () => settle()
    signal.addEventListener('abort', stop, { once: true })
    try {
      const handler = entry.handler
      void Promise.resolve(handler(values, { signal })).then(settle, stop)
    } catch {
      stop()
    }
  }
}
