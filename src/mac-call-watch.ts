// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { randomUUID } from 'node:crypto'
import type { HostWindow } from './window-contract.ts'

type Watcher = { read(): Promise<HostWindow>; close(): void }

// Renderer timers may stall while its Space is not on screen. Keep checking
// the logged-in console in the host until the route's idle timeout. No audio,
// window identity or account information is sampled by this watchdog.
export function watchMacConsole(source: Watcher, now = Date.now) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Promise<HostWindow> | undefined
  let closed = false
  let previous: number | undefined
  let continuity: string | undefined
  let interrupted: 'locked' | 'suspended' | undefined

  function sample(): Promise<HostWindow> {
    if (closed) return Promise.resolve('unknown')
    if (pending) return pending
    clearTimeout(timer)
    const started = now()
    pending = source
      .read()
      .catch((): HostWindow => 'unknown')
      .then((state) => {
        pending = undefined
        if (closed) return 'unknown'
        const time = now()
        if (previous !== undefined && (time < previous || time - previous >= 1200)) continuity = undefined
        previous = time
        if (state === 'shown' && time >= started && time - started < 1200) {
          continuity ??= randomUUID()
        } else {
          continuity = undefined
          if (state === 'locked' || state === 'suspended') interrupted = state
        }
        // A usual 200 ms renderer poll already checks the console. Only run
        // the extra sample when the renderer has stopped asking for updates.
        timer = setTimeout(() => void sample(), 500)
        timer.unref?.()
        return state
      })
    return pending
  }

  return {
    get continuity() {
      return continuity
    },
    async read(): Promise<HostWindow> {
      // A watchdog sample may predate this request. Take a new one as well.
      if (pending) await pending
      const state = await sample()
      if (closed) return 'unknown'
      const answer = interrupted ?? state
      interrupted = undefined
      return answer
    },
    close() {
      if (closed) return
      closed = true
      clearTimeout(timer)
      continuity = undefined
      source.close()
    },
  }
}
