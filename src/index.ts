// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { updateHandler } from './updates/host.ts'
import { updatePath } from './updates/catalog.ts'
import { McpRegistry } from './mcp/registry.ts'
import { XiaozhiClient } from './device/socket.ts'
import type { XiaozhiMcp } from '../types/mcp.d.ts'
import { readHistory } from './reports/history.ts'
import type { EventSource } from './reports/host.ts'
import { createActivationSession, lastOfficial, queryOfficial } from './official.ts'
import { NativeModels } from './audio/native-models.ts'
import { companionHandler, type ModelServices } from './companion/host.ts'
import { companionPath } from './companion/contract.ts'
import { createWindowHandler } from './window-host.ts'
import { WINDOW_PATH } from './window-contract.ts'
import { createSpeechHandler, type DshSpeech, type DshTts } from './voice-host.ts'
import { createModelHandler } from './audio/model-host.ts'
import { DEVICE_PATH, SPEECH_PATH, MODEL_PATH, voiceRevision, clientVersion } from './voice-contract.ts'
import { createDeviceHandler } from './device/host.ts'
import {
  GET_CODE,
  CHECK_BINDING,
  SHOW_CODE_ONCE,
  VERIFY_ONCE,
  refreshMs,
  verifyMs,
  activationReply,
  type ActivationReply,
} from './activation-contract.ts'
import { OTA_ACTION, OTA_CHANNEL, OTA_CONFIRM, OTA_LAST, type OfficialResult } from './official-contract.ts'

export const name = 'geek-old-bai-xiaozhi-client'
export const inject = ['connection']

export interface ClientHost {
  on?(name: 'session/event', fn: Parameters<EventSource>[0], options: { global: true }): () => void
  provide(
    name: 'xiaozhiClient',
    service: { version: string; revision: string; devicePath: string; speechPath: string; mcp: XiaozhiMcp },
  ): void
  connection: {
    fetch: {
      register(route: {
        path: string
        methods: ['POST']
        requestBody: 'buffered'
        fetch(request: Request): Promise<Response>
      }): () => Promise<void>
    }
  }
  effect(init: () => () => void, description?: string): void
  /** Optional Cordis service lookup (e.g. the DSH speechToText registry). */
  get(name: string): unknown
}

const operations = [OTA_LAST, OTA_ACTION, GET_CODE, CHECK_BINDING] as const
const confirmations = {
  [OTA_LAST]: OTA_LAST,
  [OTA_ACTION]: OTA_CONFIRM,
  [GET_CODE]: SHOW_CODE_ONCE,
  [CHECK_BINDING]: VERIFY_ONCE,
}
function reply(value: OfficialResult | ActivationReply | null) {
  return Response.json(value, {
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

// DSH owns /api and authenticates its exact Fetch routes before dispatching
// them (operator in 0.2, owner in 0.3+). No new listener or arbitrary URL.
export function createOtaHandler(
  lifetime: AbortSignal,
  query = queryOfficial,
  read = lastOfficial,
  activate = createActivationSession(),
) {
  let active = false
  const next = new Map<string, number>()
  return async (request: Request): Promise<Response> => {
    const { pathname, search } = new URL(request.url)
    const action = operations.find((name) => pathname === OTA_CHANNEL + '/' + name)
    const denied = () => new Response(null, { status: 403 })
    if (
      request.method !== 'POST' ||
      search ||
      !action ||
      request.headers.get('x-xiaozhi-ota') !== confirmations[action] ||
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      Number(request.headers.get('content-length')) !== 0 ||
      (await request.text()) !== '' ||
      request.signal.aborted ||
      lifetime.aborted
    )
      return denied()
    if (action === OTA_LAST) return reply(read())
    if (active || Date.now() < (next.get(action) ?? 0)) {
      return reply({
        state: 'failed',
        reason: 'busy',
        httpStatus: null,
        elapsedMs: 0,
        checkedAt: new Date().toISOString(),
      })
    }
    const cancel = AbortSignal.any([request.signal, lifetime])
    active = true
    next.set(action, Date.now() + (action === CHECK_BINDING ? verifyMs : refreshMs))
    try {
      if (action !== OTA_ACTION) {
        const result = activationReply(await activate(action, cancel))
        return cancel.aborted || !result ? denied() : reply(result)
      }
      const result = await query(cancel)
      return cancel.aborted ? denied() : reply(result)
    } catch {
      return denied()
    } finally {
      active = false
    }
  }
}

export function apply(ctx: ClientHost) {
  const lifetime = new AbortController()
  const registry = new McpRegistry(lifetime.signal)
  const fetch = createOtaHandler(lifetime.signal)
  ctx.effect(
    () => () => lifetime.abort(),
    'geek-old-bai-xiaozhi-client: release speech, device and pending requests',
  )
  ctx.connection.fetch.register({
    path: updatePath,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: updateHandler(lifetime.signal),
  })
  ctx.connection.fetch.register({
    path: WINDOW_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: createWindowHandler(lifetime.signal),
  })
  ctx.connection.fetch.register({
    path: companionPath,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: companionHandler(() => {
      const llm = ctx.get?.('llm') as ModelServices['llm'] | undefined
      const defaults = ctx.get?.('agentDefaultModel') as { currentSelection(): unknown } | undefined
      return llm ? { llm, current: () => defaults?.currentSelection() } : undefined
    }, lifetime.signal),
  })
  ctx.connection.fetch.register({
    path: SPEECH_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: createSpeechHandler(
      lifetime.signal,
      undefined,
      () => (typeof ctx.get === 'function' ? (ctx.get('speechToText') as DshSpeech | undefined) : undefined),
      () => (typeof ctx.get === 'function' ? (ctx.get('textToSpeech') as DshTts | undefined) : undefined),
      new NativeModels(lifetime.signal),
    ),
  })
  ctx.connection.fetch.register({
    path: DEVICE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: createDeviceHandler(
      lifetime.signal,
      (identity, send) => new XiaozhiClient(identity, send, registry),
      undefined,
      ctx.on
        ? {
            registry,
            history: readHistory(() => ctx.get?.('sessions')),
            subscribe: (fn) => ctx.on!('session/event', fn, { global: true }),
          }
        : undefined,
    ),
  })
  ctx.connection.fetch.register({
    path: MODEL_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: createModelHandler(lifetime.signal),
  })
  for (const action of operations) {
    ctx.connection.fetch.register({
      path: OTA_CHANNEL + '/' + action,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch,
    })
  }
  ctx.provide('xiaozhiClient', {
    version: clientVersion,
    revision: voiceRevision,
    devicePath: DEVICE_PATH,
    speechPath: SPEECH_PATH,
    mcp: registry.api,
  })
}
