// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { isRecord } from '../voice-contract.ts'

export type Route = { provider: string; model: string }
export type CompanionModel = 'default' | 'offline' | Route
export function identifier(s: unknown): s is string {
  return (
    typeof s === 'string' &&
    s.length > 0 &&
    s.length <= 180 &&
    s === s.trim() &&
    !/[\p{Cc}\p{Cf}<>\\]|:\/\//u.test(s)
  )
}
export function validRoute(value: unknown): value is Route {
  return (
    isRecord(value) &&
    Object.keys(value).length === 2 &&
    identifier(value.provider) &&
    identifier(value.model)
  )
}
export function validCompanionModel(value: unknown): value is CompanionModel {
  return value === 'default' || value === 'offline' || validRoute(value)
}
export function sameModel(a: Route, b: Route | undefined) {
  return a.provider === b?.provider && a.model === b.model
}
export function modelKey(model: CompanionModel) {
  return typeof model === 'string' ? model : JSON.stringify([model.provider, model.model])
}
export function parseModel(key: string): CompanionModel {
  if (key === 'default' || key === 'offline') return key
  let values: unknown
  try {
    values = JSON.parse(key)
  } catch {}
  if (Array.isArray(values) && values.length === 2 && identifier(values[0]) && identifier(values[1]))
    return { provider: values[0], model: values[1] }
  throw Error('模型选项无效')
}
