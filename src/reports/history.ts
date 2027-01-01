// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { isRecord } from '../voice-contract.ts'
import { sensitive, spokenSummary } from './summary.ts'
import type { reports } from '../locale/report.ts'

export type Result = { state: keyof typeof reports; summary?: string }
export type Turn = { seq: number; blocked: boolean; summary?: string; result?: Result }
export type ReportEvent = { type: string; seq: number; data: unknown }
export type ReadHistory = (id: string, signal: AbortSignal) => Promise<Result | undefined>

function visible(content: unknown) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((c) => isRecord(c) && c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n')
}

export function consume(t: Turn, e: ReportEvent) {
  t.seq = e.seq
  const data = isRecord(e.data) ? e.data : {}
  if (e.type === 'user/message') {
    if (isRecord(data.source) && data.source.kind === 'runtime-context') return
    const question = visible(data.content)
    t.blocked ||= question.length > 3200 || sensitive(question)
    t.summary = undefined
  }
  if (e.type === 'assistant/attempt' || e.type === 'tool/call') t.summary = undefined
  if (e.type === 'assistant/message') {
    const message = isRecord(data.message) ? data.message : {}
    const text = visible(message.content)
    t.summary =
      data.interrupted || t.blocked || text.length > 3200
        ? undefined
        : spokenSummary(
            text
              .replace(/!?\[[^\]\n]{0,120}\]\([^()\n]{1,500}\)/gu, '')
              .replace(/\x60[A-Za-z0-9_-]{1,40}\.(?:svg|png|jpg|jpeg|html|glb|pdf|webp)\x60/giu, '作品文件'),
          )
  }
  if (e.type !== 'turn/end') return
  const reason = isRecord(data.reason) ? data.reason.kind : undefined
  t.result =
    reason === 'completed'
      ? { state: '本轮已完成。', summary: t.summary }
      : {
          state:
            reason === 'aborted'
              ? '本轮已停止。'
              : reason === 'error' || reason === 'blocked'
                ? '本轮未完成，请查看电脑上的提示。'
                : '本轮已结束，请在电脑上查看状态。',
        }
  t.summary = undefined
}

// DSH's async public Session reader. Never open an archived chat, walk project
// directories, read inherited messages, or enqueue history for automatic speech.
type AttachedSession = {
  id: string
  seq: number
  inheritedEventCount?: number
  readEvents(from: number, to: number): Promise<readonly ReportEvent[]>
}
type Sessions = { get(id: string): AttachedSession | undefined }
export function readHistory(get: () => unknown): ReadHistory {
  return async (id, signal) => {
    if (signal.aborted || !id) return
    const store = get() as Sessions | undefined
    const session = store?.get?.(id)
    if (!session || session.id !== id || typeof session.readEvents !== 'function') return
    const end = session.seq,
      floor = session.inheritedEventCount ?? 0
    if (!Number.isSafeInteger(end) || !Number.isSafeInteger(floor) || floor < 0 || end <= floor) return
    const start = Math.max(floor, end - 512)
    const events = await session.readEvents(start, end)
    if (signal.aborted || store?.get(id) !== session || session.seq !== end || events.length !== end - start)
      return
    let last = -1
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i]
      if (!e || e.seq !== start + i) return
      if (e.type === 'turn/end') {
        if (last >= 0) return
        last = i
      }
      if (e.type === 'turn/start') {
        if (last < 0) return
        const turn: Turn = { seq: e.seq, blocked: false }
        let human = false
        for (const item of events.slice(i + 1, last + 1)) {
          if (item.type === 'user/message' && isRecord(item.data)) {
            const source = item.data.source
            if (!(isRecord(source) && source.kind === 'runtime-context') && visible(item.data.content).trim())
              human = true
          }
          consume(turn, item)
        }
        return human ? turn.result : undefined
      }
    }
    return undefined
  }
}
