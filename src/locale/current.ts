// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { language, type Language } from './report.ts'
export type LocaleSource = { getSnapshot(): { active: string }; subscribe(fn: () => void): () => void }
let selected: Language = 'zh'
const listeners = new Set<() => void>()
export function current() {
  return selected
}
export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function followLocale(source: LocaleSource) {
  const refresh = () => {
    const next = language(source.getSnapshot().active)
    if (next === selected) return
    selected = next
    for (const fn of listeners) fn()
  }
  const off = source.subscribe(refresh)
  refresh()
  return off
}
