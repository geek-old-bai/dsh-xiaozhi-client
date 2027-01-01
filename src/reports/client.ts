// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { TaskReportsUI, ReportMode } from '../../types/ui.d.ts'
import { selectedServer } from '../server-selection.ts'

export type { Sessions, Workspaces } from './workspaces.ts'
import { summarize, type Sessions, type Workspaces, type Row } from './workspaces.ts'

const key = 'xiaozhi-client.task-reports.v1'
// Do not require a DOM when a headless host only registers the client service.
let events: EventTarget | undefined
const changes = () => (events ??= new EventTarget())
let spaces: Workspaces['list'] | undefined
export function trackWorkspaces(workspaces: Workspaces) {
  const source = (spaces = workspaces.list)
  const notify = () => changes().dispatchEvent(new Event('focus'))
  const off = source.subscribe(notify)
  notify()
  return () => {
    off()
    if (spaces === source) spaces = undefined
    notify()
  }
}
export function workspaceCounts() {
  return summarize(list, spaces)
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
export function reportSettingsChanged() {
  changes().dispatchEvent(new Event('mode'))
}
export const taskReports: TaskReportsUI = {
  managed: () => overrides.size > 0,
  mode() {
    const override = [...overrides.values()].at(-1)
    if (override) return override
    try {
      return localStorage.getItem(key) === 'off' ? 'off' : 'client'
    } catch {
      return 'client'
    }
  },
  delivery(value, server = selectedServer().kind) {
    const fallback = server === 'selfHosted' ? 'xiaozhi' : 'local'
    try {
      const legacy = key + '.delivery'
      const setting = legacy + '.' + server
      if (value !== undefined) {
        if (value !== 'local' && value !== 'xiaozhi') throw new Error()
        localStorage.setItem(setting, value)
        reportSettingsChanged()
      }
      // Older builds only wrote the shared setting on explicit selection.
      const saved = localStorage.getItem(setting) ?? localStorage.getItem(legacy)
      return saved === 'local' || saved === 'xiaozhi' ? saved : fallback
    } catch {
      return fallback
    }
  },
  localReadout(value) {
    try {
      const setting = key + '.local-readout'
      if (value !== undefined) {
        localStorage.setItem(setting, value ? 'on' : 'off')
        reportSettingsChanged()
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
    reportSettingsChanged()
    return true
  },
  use(mode) {
    const id = Symbol()
    overrides.set(id, mode)
    reportSettingsChanged()
    return () => {
      overrides.delete(id)
      reportSettingsChanged()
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
