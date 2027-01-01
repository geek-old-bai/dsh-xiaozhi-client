// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { reportText, type Language, type reports } from '../locale/report.ts'
import { isRecord } from '../voice-contract.ts'

export type Row = {
  id: string
  running?: boolean
  blank?: boolean
  cwd?: string
  retainedBy?: { mainView?: number }
}
type Store<T> = { list: { getSnapshot(): T; subscribe(fn: () => void): () => void } }
export type Sessions = Store<{
  ids?: readonly string[]
  byId: Record<string, Row | undefined>
  phase?: string
}>
export type Workspaces = Store<{
  items: readonly { sessionIds: readonly string[] }[]
  archivedSessionIds?: readonly string[]
  phase?: string
}>

// Only numeric aggregates cross the UI/device boundary. Do not send titles, cwd or background IDs.
export type WorkspaceCounts = {
  total: number
  running: number
  visible: number
  current: number
  groups: [number, number][]
  count: number
}
const limit = 128
export function summarize(
  sessions?: Sessions['list'],
  workspaces?: Workspaces['list'],
): WorkspaceCounts | undefined {
  const rows = sessions?.getSnapshot()
  if (!rows || (rows.phase && rows.phase !== 'ready')) return
  const catalog = workspaces?.getSnapshot()
  if (catalog?.phase === 'pending') return
  const archived = new Set(catalog?.archivedSessionIds)
  const membership = new Map<string, number>()
  const groups: [number, number][] = []
  for (const item of catalog?.items ?? []) {
    groups.push([0, 0])
    for (const id of item.sessionIds) if (!membership.has(id)) membership.set(id, groups.length)
  }
  const byDirectory = new Map<string, number>()
  let total = 0,
    running = 0,
    current = 0,
    visible = 0
  const ids = new Set(rows.ids ?? Object.keys(rows.byId))
  for (const key of ids) {
    const row = rows.byId[key]
    if (!row || (!row.running && (row.blank || archived.has(row.id)))) continue
    let index = membership.get(row.id)
    if (!index) {
      const dir = row.cwd ?? ''
      index = byDirectory.get(dir)
      if (!index) {
        groups.push([0, 0])
        index = groups.length
        byDirectory.set(dir, index)
      }
    }
    const group = groups[index - 1]!
    group[0]++
    total++
    if (row.running) {
      group[1]++
      running++
    }
    if (row.retainedBy?.mainView) {
      visible++
      current = index
    }
  }
  return {
    total,
    running,
    visible,
    current: visible === 1 ? current : 0,
    count: groups.length,
    groups: groups.slice(0, limit),
  }
}
const count = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 10000000
export function validCounts(v: unknown): v is WorkspaceCounts {
  if (
    !isRecord(v) ||
    !count(v.total) ||
    !count(v.running) ||
    !count(v.visible) ||
    !count(v.current) ||
    !count(v.count) ||
    v.running > v.total ||
    v.visible > v.total ||
    v.current > v.count ||
    !Array.isArray(v.groups) ||
    v.groups.length !== Math.min(limit, v.count)
  )
    return false
  let total = 0,
    running = 0
  for (const pair of v.groups) {
    if (!Array.isArray(pair) || pair.length !== 2 || !count(pair[0]) || !count(pair[1]) || pair[1] > pair[0])
      return false
    total += pair[0]
    running += pair[1]
  }
  return v.count > limit
    ? total <= v.total && running <= v.running
    : total === v.total && running === v.running
}
export function overview(data: WorkspaceCounts | undefined, locale: Language, group?: number) {
  const t = (k: keyof typeof reports) => reportText(locale, k)
  if (!data) return t('工作区列表暂不可用。')
  const line = (n: number) => {
    const pair = data.groups[n - 1]
    return !pair
      ? t('没有匹配的工作区。')
      : t('工作区') + ' ' + n + ' · ' + t('运行中') + ' ' + pair[1] + ' / ' + pair[0]
  }
  if (group !== undefined) return line(group)
  const active = data.groups.flatMap((pair, i) => (pair[1] ? [i + 1] : []))
  const parts = [
    t('工作区') +
      ' ' +
      data.count +
      ' · ' +
      t('会话') +
      ' ' +
      data.total +
      ' · ' +
      t('运行中') +
      ' ' +
      data.running,
  ]
  if (data.current) parts.push(t('当前') + ' ' + line(data.current))
  const others = [...active, ...data.groups.flatMap((pair, i) => (!pair[1] ? [i + 1] : []))].filter(
    (n) => n !== data.current,
  )
  parts.push(...others.slice(0, 5).map(line))
  if (others.length > 5 || data.count > limit) parts.push(t('仅列出部分工作区。'))
  return parts.join(locale === 'zh' || locale === 'ja' ? '。' : '. ')
}
