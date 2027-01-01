// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { voiceHandler } from '../voice-host.ts'
import { isRecord } from '../voice-contract.ts'
import { identifier, validRoute, sameModel, type Route } from './model.ts'
import {
  companionTag,
  deadline,
  responseLimit,
  usableReply,
  validTurn,
  type Prompt,
  type ResponseData,
} from './contract.ts'

type Entry = { id: string; name?: string }
type Options = Route & {
  purpose: 'xiaozhi-companion'
  system: string
  maxTokens: number
  messages: { role: 'user'; content: { type: 'text'; text: string }[] }[]
  tools: { name: string; description: string; parameters: object }[]
  reasoningEffort?: string
  signal: AbortSignal
}
export type ModelServices = {
  current?: () => unknown
  llm: {
    listProviders(): readonly Entry[]
    listModels(provider: string): Promise<readonly Entry[]>
    resolveModelInfo(
      provider: string,
      model: string,
      signal: AbortSignal,
    ): Promise<{ reasoning?: { efforts?: readonly { id: string }[] } }>
    stream(options: Options): AsyncIterable<unknown>
  }
}
const system =
  '你是小智，用简短自然的中文回答。history 是最近的问答，text 是本轮用户的话。不要声称操作过设备，不要索取或复述隐私信息。'
function current(ctx: ModelServices): Route | undefined {
  const value = ctx.current?.()
  if (!isRecord(value)) return
  const route = { provider: value.provider, model: value.model }
  return validRoute(route) ? route : undefined
}
async function groups(ctx: ModelServices) {
  const providers = ctx.llm.listProviders().filter((p) => identifier(p.id))
  const rows = await Promise.all(
    providers.map(async (p) => {
      try {
        const list = await ctx.llm.listModels(p.id)
        return list.filter((m) => identifier(m.id)).map((m) => ({ provider: p.id, model: m.id }))
      } catch {
        return []
      }
    }),
  )
  return rows.flat()
}

export async function complete(
  ctx: ModelServices,
  turn: Prompt,
  signal: AbortSignal,
): Promise<ResponseData | undefined> {
  const chosen = turn.model === 'default' ? current(ctx) : turn.model
  if (!chosen) return
  const { provider, model } = chosen
  // Overrides are scoped to this companion. They must exist in the DSH
  // registry, and cannot redirect a turn to an arbitrary endpoint.
  if (turn.model !== 'default') {
    if (!ctx.llm.listProviders().some((p) => p.id === provider)) return
    if (!(await ctx.llm.listModels(provider)).some((m) => m.id === model)) return
  }
  signal.throwIfAborted()
  const info = await ctx.llm.resolveModelInfo(provider, model, signal)
  const effort = ['off', 'none', 'minimal', 'low'].find((id) =>
    info.reasoning?.efforts?.some((e) => e.id === id),
  )
  const history = sameModel(chosen, turn.previous) ? turn.history : []
  const input = {
    history,
    text: turn.text,
  }
  const options: Options = {
    provider,
    model,
    purpose: 'xiaozhi-companion',
    system,
    tools: [],
    messages: [{ role: 'user', content: [{ type: 'text', text: JSON.stringify(input) }] }],
    ...(effort ? { reasoningEffort: effort } : {}),
    maxTokens: 640,
    signal,
  }
  signal.throwIfAborted()
  if (turn.model === 'default' && !sameModel(chosen, current(ctx))) return
  let deltas = '',
    final = '',
    finished = false
  for await (const chunk of ctx.llm.stream(options)) {
    signal.throwIfAborted()
    if (!isRecord(chunk) || finished || chunk.type === 'error') return
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string') deltas += chunk.text
    else if (chunk.type === 'block-end' && isRecord(chunk.block)) {
      const block = chunk.block
      if (block.type === 'text' && typeof block.text === 'string') final += block.text
      if (block.type === 'tool-call') return
    } else if (chunk.type === 'finish') {
      if (!isRecord(chunk.reason) || chunk.reason.kind !== 'stop') return
      finished = true
    }
    if (final.length > responseLimit || deltas.length > responseLimit) return
  }
  signal.throwIfAborted()
  if (
    !finished ||
    (deltas && final && deltas !== final) ||
    (turn.model === 'default' && !sameModel(chosen, current(ctx)))
  )
    return
  const text = (final || deltas).replace(/\s+/gu, ' ').trim()
  const answer = { route: chosen, text, calls: [] }
  return usableReply(answer) ? answer : undefined
}

export function companionHandler(services: () => ModelServices | undefined, lifetime: AbortSignal) {
  let busy = 0
  return voiceHandler(
    companionTag,
    18000,
    async (msg, signal) => {
      const listing = msg.op === 'models' && Object.keys(msg).length === 1
      if (!listing && !validTurn(msg)) return
      const ctx = services()
      if (!ctx || busy >= 4 || lifetime.aborted) return { ok: false, error: 'unavailable' }
      const scope = AbortSignal.any([lifetime, signal, AbortSignal.timeout(listing ? 9000 : deadline)])
      busy++
      try {
        if (listing) return { ok: true, selected: current(ctx), models: await groups(ctx) }
        if (!validTurn(msg)) return
        if (msg.model === 'default' && !current(ctx)) return { ok: false, error: 'missing' }
        const answer = await complete(ctx, msg, scope)
        return answer && !scope.aborted ? { ok: true, ...answer } : { ok: false, error: 'invalid' }
      } catch {
        return { ok: false, error: scope.aborted ? 'timeout' : 'unavailable' }
      } finally {
        busy--
      }
    },
    lifetime,
  )
}
