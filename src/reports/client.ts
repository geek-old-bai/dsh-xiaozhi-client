// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { TaskReportsUI, ReportMode } from '../../types/ui.d.ts'

const key = 'xiaozhi-client.task-reports.v1'
// Do not require a DOM when a headless host only registers the client service.
let events: EventTarget | undefined
const changes = () => (events ??= new EventTarget())
type Row = { id: string; running?: boolean; retainedBy?: { mainView?: number } }
export type Sessions = {
  list: { getSnapshot(): { byId: Record<string, Row | undefined> }; subscribe(fn: () => void): () => void }
}
let list: Sessions['list'] | undefined
export function trackFocus(sessions: Sessions) {
  list = sessions?.list
  const notify = () => changes().dispatchEvent(new Event('focus'))
  const off = list?.subscribe(notify)
  notify()
  return () => {
    off?.()
    if (list === sessions?.list) list = undefined
    notify()
  }
}
export function focus() {
  const rows = Object.values(list?.getSnapshot().byId ?? {}).filter(
    (r): r is Row => !!r?.retainedBy?.mainView,
  )
  const current = rows.length === 1 ? rows[0] : undefined
  return { session: current?.id ?? '', running: !!current?.running }
}
export function running() {
  return Object.values(list?.getSnapshot().byId ?? {}).some((row) => row?.running === true)
}
const overrides = new Map<symbol, ReportMode>()
function changed() {
  changes().dispatchEvent(new Event('mode'))
}
export const taskReports: TaskReportsUI = {
  mode() {
    const override = [...overrides.values()].at(-1)
    if (override) return override
    try {
      return localStorage.getItem(key) === 'off' ? 'off' : 'client'
    } catch {
      return 'client'
    }
  },
  localReadout(value) {
    try {
      const setting = key + '.local-readout'
      if (value !== undefined) {
        localStorage.setItem(setting, value ? 'on' : 'off')
        changed()
      }
      return localStorage.getItem(setting) !== 'off'
    } catch {
      return false
    }
  },
  enabled(enabled) {
    try {
      localStorage.setItem(key, enabled ? 'on' : 'off')
    } catch {
      return false
    }
    changed()
    return true
  },
  use(mode) {
    const id = Symbol()
    overrides.set(id, mode)
    changed()
    return () => {
      overrides.delete(id)
      changed()
    }
  },
  subscribe(listener) {
    const handler = () => listener(taskReports.mode())
    changes().addEventListener('mode', handler)
    return () => changes().removeEventListener('mode', handler)
  },
}
export function followFocus(fn: () => void, signal: AbortSignal) {
  changes().addEventListener('focus', fn, { signal })
  fn()
}
