// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import manifest from '../../package.json' with { type: 'json' }
import { OTA_CHANNEL } from '../official-contract.ts'
import { isRecord } from '../voice-contract.ts'

export const repository = 'https://github.com/geek-old-bai/dsh-xiaozhi-client'
export const indexURL =
  'https://raw.githubusercontent.com/geek-old-bai/dsh-xiaozhi-client/main/market/index.json'
export const updatePath = OTA_CHANNEL + '/client-update'
export const updateTag = 'xiaozhi-update-v1'
export type Release = { version: string; commit: string }
export function stable(value: unknown): value is string {
  return typeof value === 'string' && /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(value)
}
export function compare(a: string, b: string) {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number)
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}
export function release(value: unknown): Release | undefined {
  if (
    !isRecord(value) ||
    !stable(value.version) ||
    typeof value.commit !== 'string' ||
    !/^[0-9a-f]{40}$/.test(value.commit)
  )
    return
  return { version: value.version, commit: value.commit }
}
// Do not accept links, titles or executable directives from the network.
export function latest(index: unknown) {
  if (!isRecord(index) || index.format !== 1 || !Array.isArray(index.plugins)) return
  const plugins = index.plugins.filter((item) => isRecord(item) && item.name === manifest.name)
  if (plugins.length !== 1 || !Array.isArray(plugins[0].versions)) return
  let best: Release | undefined
  for (const row of plugins[0].versions) {
    if (!isRecord(row) || !isRecord(row.source)) continue
    const source = row.source
    if (source.type !== 'git' || source.url !== repository || source.path !== undefined) continue
    const item = release({ version: row.version, commit: source.commit })
    if (item && (!best || compare(item.version, best.version) > 0)) best = item
  }
  return best
}
