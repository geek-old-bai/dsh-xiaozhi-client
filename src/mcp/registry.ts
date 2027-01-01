// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { McpTool, McpValue, McpHandler, XiaozhiMcp } from '../../types/mcp.d.ts'
import { isRecord } from '../voice-contract.ts'

export const deviceStatus: McpTool = {
  name: 'self.get_device_status',
  description: '查询小智本机连接状态和当前通话音频格式。',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
}

type Field = McpTool['inputSchema']['properties'][string]
type Entry = {
  /** Internal only. A report overview and a result can be requested in one spoken turn. */
  reportScopes?: true
  sent?: (signal: AbortSignal) => void
  tool: McpTool
  handler: McpHandler
  lifetime: AbortController
}
const validName = (name: string) =>
  /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(name) &&
  !Object.hasOwn(Object.prototype, name) &&
  name !== 'prototype'
const validText = (text: unknown, n: number) =>
  typeof text === 'string' &&
  text.trim() &&
  text.length <= n &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text)
const keys = (obj: object, allowed: string[]) => Object.keys(obj).every((k) => allowed.includes(k))
function scalar(type: Field['type'], v: unknown): v is McpValue {
  if (type === 'integer') return Number.isSafeInteger(v)
  if (type === 'number') return Number.isFinite(v)
  if (type === 'boolean') return typeof v === 'boolean'
  return type === 'string' && typeof v === 'string' && v.length <= 2048
}
function validate(tool: McpTool) {
  const fail = () => {
    throw new TypeError('Invalid MCP tool definition')
  }
  if (
    !isRecord(tool) ||
    !keys(tool, ['name', 'description', 'inputSchema']) ||
    typeof tool.name !== 'string' ||
    !validName(tool.name) ||
    tool.name.startsWith('self.') ||
    !validText(tool.description, 512) ||
    !isRecord(tool.inputSchema)
  )
    fail()
  const schema = tool.inputSchema
  const { properties, required = [] } = schema
  if (
    !keys(schema, ['type', 'properties', 'required', 'additionalProperties']) ||
    schema.type !== 'object' ||
    (schema.additionalProperties !== undefined && schema.additionalProperties !== false) ||
    !isRecord(properties) ||
    Object.keys(properties).length > 16 ||
    !Array.isArray(required) ||
    new Set(required).size !== required.length ||
    required.some((k) => typeof k !== 'string' || !Object.hasOwn(properties, k))
  )
    fail()
  for (const [name, field] of Object.entries(properties)) {
    const choices = field?.enum
    if (
      !validName(name) ||
      !isRecord(field) ||
      !keys(field, ['description', 'type', 'enum']) ||
      !['string', 'integer', 'number', 'boolean'].includes(field.type) ||
      (field.description !== undefined && !validText(field.description, 256)) ||
      (choices !== undefined &&
        (!Array.isArray(choices) ||
          !choices.length ||
          choices.length > 32 ||
          choices.some((v) => !scalar(field.type, v))))
    )
      fail()
  }
  schema.additionalProperties = false
  if (Buffer.byteLength(JSON.stringify(tool)) > 4096) fail()
}
export function parseArguments(tool: McpTool, args: unknown) {
  if (!isRecord(args)) return
  const { properties, required = [] } = tool.inputSchema
  if (required.some((k) => !Object.hasOwn(args, k))) return
  const values: Record<string, McpValue> = Object.create(null)
  for (const [name, v] of Object.entries(args)) {
    if (!Object.hasOwn(properties, name)) return
    const field = properties[name]
    if (!scalar(field.type, v) || (field.enum && !field.enum.includes(v))) return
    values[name] = v
  }
  return Object.freeze(values)
}

/** One registry per DSH host. Only the registration facade is provided to plugins. */
export class McpRegistry {
  #tools = new Map<string, Entry>()
  #closed = false
  constructor(lifetime?: AbortSignal) {
    if (lifetime?.aborted) this.#closed = true
    else
      lifetime?.addEventListener(
        'abort',
        () => {
          this.#closed = true
          const entries = [...this.#tools.values()]
          this.#tools.clear()
          for (const entry of entries) entry.lifetime.abort()
        },
        { once: true },
      )
  }
  readonly api: XiaozhiMcp = Object.freeze({
    registerTool: (definition: McpTool, handler: McpHandler) => {
      if (this.#closed) throw Error('MCP registry closed')
      const tool = structuredClone(definition)
      validate(tool)
      if (typeof handler !== 'function' || this.#tools.has(tool.name) || this.#tools.size >= 31)
        throw Error('Duplicate or invalid MCP tool, or registry full')
      const entry = { tool, handler, lifetime: new AbortController() }
      this.#tools.set(tool.name, entry)
      return () => {
        if (this.#tools.get(tool.name) !== entry) return
        this.#tools.delete(tool.name)
        entry.lifetime.abort()
      }
    },
  })
  list() {
    return Array.from(this.#tools.values(), (e) => structuredClone(e.tool))
  }
  get(name: string) {
    return this.#tools.get(name)
  }
}
