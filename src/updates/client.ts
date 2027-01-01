// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { clientVersion } from '../voice-contract.ts'
import { voicePost } from '../voice-client.ts'
import { compare, release, updatePath, updateTag, type Release } from './catalog.ts'

const day = 86400000
const pref = 'xiaozhi-client.updates.v1'
const cache = 'xiaozhi-client.last-update.v1'
export type UpdateState = {
  enabled: boolean
  checking: boolean
  failed: boolean
  checkedAt?: number
  latest?: Release
  newer: boolean
}
export function createUpdates(
  life: AbortSignal,
  openPlugins?: () => void,
  request = (op: string) => voicePost(updatePath, updateTag, { op }, life, 11500),
  store?: Pick<Storage, 'getItem' | 'setItem'>,
) {
  try {
    store ??= window.localStorage
  } catch {}
  const read = (key: string) => {
    try {
      return store?.getItem(key)
    } catch {
      return null
    }
  }
  const save = (key: string, value: string) => {
    try {
      store?.setItem(key, value)
    } catch {}
  }
  const listeners = new Set<(s: Readonly<UpdateState>) => void>()
  let state: UpdateState = { enabled: read(pref) === 'on', checking: false, failed: false, newer: false }
  try {
    const saved = JSON.parse(read(cache) || 'null')
    const latest = release(saved?.latest)
    if (
      latest &&
      Number.isSafeInteger(saved.checkedAt) &&
      saved.checkedAt > 0 &&
      saved.checkedAt <= Date.now()
    ) {
      state = {
        ...state,
        latest,
        checkedAt: saved.checkedAt,
        newer: compare(latest.version, clientVersion) > 0,
      }
    }
  } catch {}
  let timer: ReturnType<typeof setTimeout> | undefined
  function publish(change: Partial<UpdateState>) {
    if (life.aborted) return
    state = Object.freeze({ ...state, ...change })
    for (const fn of listeners) fn(state)
  }
  function schedule() {
    clearTimeout(timer)
    if (!state.enabled || life.aborted || state.checking) return
    const delay = state.failed ? day : Math.min(day, Math.max(0, (state.checkedAt ?? 0) + day - Date.now()))
    timer = setTimeout(() => void check(), delay)
  }
  async function check() {
    if (state.checking || life.aborted) return
    clearTimeout(timer)
    publish({ checking: true, failed: false })
    try {
      const answer = await request('check')
      life.throwIfAborted()
      const latest = answer.ok === true ? release(answer.release) : undefined
      if (!latest) throw Error('Unavailable')
      const checkedAt = Date.now()
      save(cache, JSON.stringify({ latest, checkedAt }))
      publish({ latest, checkedAt, newer: compare(latest.version, clientVersion) > 0, checking: false })
    } catch {
      publish({ checking: false, failed: true })
    }
    schedule()
  }
  let changed = false
  async function start() {
    if (changed || life.aborted || read(pref) === 'off') return
    if (read(pref) !== 'on') {
      try {
        const reply = await request('preferences')
        if (changed || life.aborted || !reply.ok || reply.installed !== true) return
        publish({ enabled: true })
      } catch {
        return
      }
    }
    schedule()
  }
  const startup = life.aborted ? undefined : setTimeout(() => void start(), 5000)
  life.addEventListener(
    'abort',
    () => {
      clearTimeout(startup)
      clearTimeout(timer)
      listeners.clear()
    },
    { once: true },
  )
  return {
    check,
    openPlugins,
    enable(enabled: boolean) {
      if (life.aborted) return
      changed = true
      save(pref, enabled ? 'on' : 'off')
      publish({ enabled })
      schedule()
    },
    subscribe(listener: (s: Readonly<UpdateState>) => void) {
      if (!life.aborted) {
        listeners.add(listener)
        listener(state)
      }
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
