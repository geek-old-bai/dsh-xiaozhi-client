// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { voicePost } from './voice-client.ts'
import { isWindowsDesktop, WINDOW_PATH, WINDOW_TAG, windowState, type HostWindow } from './window-contract.ts'
import { recordCall } from './call-history.ts'

type Check = (watch: boolean, signal: AbortSignal) => Promise<HostWindow>
type Failure = Exclude<HostWindow, 'front' | 'shown'>
export type ComputerActivity = 'start' | 'complete' | 'revoke'
const check: Check = async (watch, signal) => {
  const res = await voicePost(
    WINDOW_PATH,
    WINDOW_TAG,
    { op: watch ? 'watch' : 'state' },
    signal,
    watch ? 1800 : 10800,
  )
  return res.ok && windowState(res.state) ? res.state : 'unknown'
}
export function desktopWindow(): CallWindow | undefined {
  return isWindowsDesktop() ? new CallWindow(check) : undefined
}

export async function mayResumeVoice(signal: AbortSignal) {
  if (signal.aborted || document.hidden) return false
  if (!isWindowsDesktop()) return true
  const state = await check(false, signal)
  return !signal.aborted && !document.hidden && (state === 'front' || state === 'shown')
}

/** Only a real CUA tool event in this live conversation arms a handoff.
 * Retaining the call is separate from permitting live audio. A new cover
 * first invalidates all pending samples. An old poll cannot reopen a mic. */
export class CallWindow {
  #read: Check
  #armed = false
  #poll?: AbortController
  #verifiedAt?: number
  #reported = false
  #scope = new AbortController()
  #pause: (mute: boolean) => void = () => {}
  #lost: (reason: Failure) => void = () => {}
  #clock: () => number
  constructor(read: Check, clock = () => performance.now()) {
    this.#read = read
    this.#clock = clock
  }
  bind(signal: AbortSignal, pause: (mute: boolean) => void, lost: (reason: Failure) => void) {
    signal.throwIfAborted()
    this.#pause = pause
    this.#lost = lost
    signal.addEventListener(
      'abort',
      () => {
        this.#scope.abort()
        this.#armed = false
        this.#stop()
      },
      { once: true },
    )
  }
  get retained() {
    return !!this.#poll
  }
  get verified() {
    return this.retained && this.#verifiedAt !== undefined && this.#clock() - this.#verifiedAt < 1200
  }
  warm() {
    if (!this.#scope.signal.aborted && !this.retained)
      void this.#read(false, this.#scope.signal).catch(() => {})
  }
  computer(event: ComputerActivity) {
    if (this.#scope.signal.aborted) return
    const warm = event === 'start' && !this.#armed && !this.retained
    this.#armed = event === 'start'
    if (warm) this.warm()
    // A successful result can arrive before the user brings DSH back.
    // Finish this cover but do not authorize a second one.
    if (event === 'revoke' && this.retained) this.#fail('hidden')
  }
  change(hidden: boolean) {
    if (this.#scope.signal.aborted) return
    if (!hidden) {
      if (this.retained) {
        if (this.#reported) recordCall('visible')
        this.#stop()
        this.#pause(false)
      }
      return
    }
    if (this.retained || !this.#armed) return
    const poll = (this.#poll = new AbortController())
    this.#pause(true)
    void this.#watch(poll)
  }
  #stop() {
    this.#poll?.abort()
    this.#poll = undefined
    this.#verifiedAt = undefined
    this.#reported = false
  }
  #fail(reason: Failure) {
    this.#stop()
    this.#lost(reason)
  }
  async #watch(poll: AbortController) {
    try {
      let recheck = false
      while (this.#poll === poll) {
        const initial = this.#verifiedAt === undefined
        const start = this.#clock()
        const state = await this.#read(!initial || recheck, poll.signal)
        if (this.#poll !== poll) return
        if (state !== 'shown' && state !== 'front') return this.#fail(state)
        // Windows can restore focus just before Chromium reports visible.
        // Give visibilitychange one poll to catch up, muted. Never reopen
        // the track on a delayed response, e.g. after the machine sleeps.
        if (state === 'front' || this.#clock() - start >= 1200) {
          if (recheck) return this.#fail('unknown')
          recheck = true
          if (!initial) {
            this.#verifiedAt = undefined
            this.#pause(true)
          }
          continue
        }
        recheck = false
        this.#verifiedAt = this.#clock()
        if (initial) {
          if (!this.#reported) recordCall('covered')
          this.#reported = true
          this.#pause(false)
        }
      }
    } catch {
      if (this.#poll === poll) this.#fail('unknown')
    }
  }
}
