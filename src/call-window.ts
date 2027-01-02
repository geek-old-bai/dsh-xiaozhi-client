// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { voicePost } from './voice-client.ts'
import { isCallDesktop, WINDOW_PATH, WINDOW_TAG, windowState, type HostWindow } from './window-contract.ts'
import { recordCall } from './call-history.ts'

type Sample = HostWindow | { state: 'shown'; continuity: string }
type Check = (watch: boolean, signal: AbortSignal) => Promise<Sample>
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
  if (!res.ok || !windowState(res.state)) return 'unknown'
  if (res.state === 'shown' && typeof res.continuity === 'string' && res.continuity.length === 36)
    return { state: res.state, continuity: res.continuity }
  return res.state
}
export function desktopWindow(background = true): CallWindow | undefined {
  return isCallDesktop() ? new CallWindow(check, Date.now, background) : undefined
}

export async function mayResumeVoice(signal: AbortSignal) {
  if (signal.aborted || document.hidden) return false
  if (!isCallDesktop()) return true
  const sample = await check(false, signal)
  const state = typeof sample === 'string' ? sample : sample.state
  return !signal.aborted && !document.hidden && (state === 'front' || state === 'shown')
}

// A call owns its own native session checks. Computer-use events never grant
// microphone access. Losing visibility or a fresh check discards queued audio.
export class CallWindow {
  #read: Check
  #clock: () => number
  #background: boolean
  #revision = 0
  #verifiedAt?: number
  #scope = new AbortController()
  #bound = false
  #muted?: boolean
  #pause: (mute: boolean) => void = () => {}
  #lost: (reason: Failure) => void = () => {}
  constructor(read: Check, clock = Date.now, background = true) {
    this.#read = read
    this.#clock = clock
    this.#background = background
  }
  bind(signal: AbortSignal, pause: (mute: boolean) => void, lost: (reason: Failure) => void) {
    signal.throwIfAborted()
    if (this.#bound) throw Error('Desktop voice already bound')
    this.#bound = true
    this.#pause = pause
    this.#lost = lost
    signal.addEventListener('abort', () => this.#scope.abort(), { once: true })
    this.#mute(true)
    void this.#watch()
  }
  get retained() {
    return this.#background && this.#bound && !this.#scope.signal.aborted
  }
  get verified() {
    if (this.#verifiedAt === undefined || this.#scope.signal.aborted) return false
    const elapsed = this.#clock() - this.#verifiedAt
    return elapsed >= 0 && elapsed < 1200
  }
  warm() {
    if (!this.#bound && !this.#scope.signal.aborted)
      void this.#read(false, this.#scope.signal).catch(() => {})
  }
  computer(event: ComputerActivity) {
    if (event === 'start') this.warm()
  }
  change(hidden: boolean) {
    if (!this.#bound || this.#scope.signal.aborted) return
    this.invalidate()
    if (hidden && !this.#background) return this.#fail('hidden')
    recordCall(hidden ? 'covered' : 'visible')
  }
  invalidate() {
    if (!this.#bound || this.#scope.signal.aborted) return
    this.#revision++
    this.#mute(true)
  }
  #mute(value: boolean) {
    if (value) this.#verifiedAt = undefined
    if (this.#muted === value) return
    this.#muted = value
    this.#pause(value)
  }
  #fail(reason: Failure) {
    this.#scope.abort()
    this.#mute(true)
    this.#lost(reason)
  }
  async #watch() {
    const { signal } = this.#scope
    let poll = false
    let last = this.#clock()
    let retryDelay = 900
    let continuity: string | undefined
    let recheck: string | undefined
    while (!signal.aborted) {
      const revision = this.#revision
      const sample = await this.#read(poll, signal).catch(() => 'unknown' as const)
      if (signal.aborted) return
      const state = typeof sample === 'string' ? sample : sample.state
      if (state !== 'unknown') retryDelay = 900
      const observed = typeof sample === 'string' ? undefined : sample.continuity
      const now = this.#clock()
      const gap = now - last
      last = now
      if (state === 'locked' || state === 'hidden' || state === 'suspended') return this.#fail(state)
      if (state === 'minimized' && !this.#background) return this.#fail(state)
      if (gap < 0) return this.#fail('suspended')
      if (poll && gap > 4000) {
        // A renderer stall is recoverable only if the host kept checking the
        // same unlocked console. Never unmute from the stalled request itself.
        if (!this.retained || !continuity) return this.#fail('suspended')
        recheck = continuity
        this.#mute(true)
        continue
      }
      if (recheck && observed !== recheck) return this.#fail('suspended')
      if (observed && continuity && observed !== continuity) {
        // A short failed read can restart the helper. Stay muted until a
        // second fresh check agrees. A long stall above still requires the
        // original, uninterrupted watch.
        continuity = observed
        recheck = observed
        this.#mute(true)
        continue
      }
      recheck = undefined
      if (observed) continuity = observed
      poll = true
      if (revision !== this.#revision || state === 'unknown' || gap >= 1200) {
        this.#mute(true)
        if (state === 'unknown') {
          // An unavailable route can return synchronously. Back off without
          // closing the call, and never grant audio on a transport failure.
          await new Promise<void>((resolve) => {
            const stop = () => {
              clearTimeout(timer)
              signal.removeEventListener('abort', stop)
              resolve()
            }
            const timer = setTimeout(stop, retryDelay)
            retryDelay = Math.min(2400, retryDelay * 2)
            signal.addEventListener('abort', stop, { once: true })
          })
        }
        continue
      }
      this.#verifiedAt = now
      this.#mute(false)
    }
  }
}
