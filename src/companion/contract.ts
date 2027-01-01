// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { OTA_CHANNEL } from '../official-contract.ts'
import { isRecord } from '../voice-contract.ts'
import { sensitive } from './privacy.ts'
import { validRoute, type Route } from './model.ts'

export const companionPath = OTA_CHANNEL + '/companion'
export const companionTag = 'xiaozhi-companion-v1'
export const turnLimit = 4
export const responseLimit = 360
export const inputLimit = 480
export const deadline = 35000
export type Pair = { question: string; answer: string }
export type Prompt = {
  op: 'turn'
  model: 'default' | Route
  text: string
  history: Pair[]
  previous?: Route
}
export type ResponseData = { route: Route; text: string; calls: never[] }

export function plain(value: unknown, limit: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= limit &&
    value === value.trim() &&
    !/[\p{Cc}\p{Cf}]/u.test(value)
  )
}
// Keep identity disclosures, credentials and urgent safety language away
// from both context memory and any configured provider. This is a heuristic.
export function privateLine(value: string) {
  const normalized = value.normalize('NFKC').replace(/[\s，。！？,.!?]/gu, '')
  if (/不想活|想死|想自杀|伤害自己|割腕|想跳楼|想消失|我住在|我家在|我的学校|我在.+上学/u.test(normalized))
    return true
  return sensitive(value.replace(/(?:你|小智)(?:的名字|叫什么名字)|我叫小智/gu, ''))
}
export function safePair(pair: unknown): pair is Pair {
  return (
    isRecord(pair) &&
    Object.keys(pair).length === 2 &&
    plain(pair.question, inputLimit) &&
    plain(pair.answer, responseLimit) &&
    !privateLine(pair.question) &&
    !privateLine(pair.answer)
  )
}
export function validTurn(p: Record<string, unknown>): p is Record<string, unknown> & Prompt {
  return (
    p.op === 'turn' &&
    Object.keys(p).every((k) => ['op', 'model', 'text', 'history', 'previous'].includes(k)) &&
    (p.model === 'default' || validRoute(p.model)) &&
    (p.previous === undefined || validRoute(p.previous)) &&
    plain(p.text, inputLimit) &&
    !privateLine(p.text) &&
    Array.isArray(p.history) &&
    p.history.length <= turnLimit &&
    p.history.every(safePair)
  )
}
export function usableReply(reply: unknown): reply is ResponseData {
  return (
    isRecord(reply) &&
    validRoute(reply.route) &&
    Array.isArray(reply.calls) &&
    reply.calls.length === 0 &&
    plain(reply.text, responseLimit) &&
    !privateLine(reply.text)
  )
}
