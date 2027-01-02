// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { RetryCause, RetryHint } from './voiceprint-feedback.ts'
import type { CallReason } from '../call-history.ts'
import type { Analysis } from './protocol.ts'
import type { Progress } from './catalog.ts'
import { playConnectionTone } from './connection-tone.ts'
import type { Playback } from './playback.ts'
import { SpeechSegments, type VoiceHooks } from './vad.ts'
import type { AudioSettings } from './settings.ts'
import type { FrameModel } from './webrtc.ts'
import { prepareKeyword } from './keyword.ts'

export type WakeResponse = 'playing' | 'voiced' | 'fallback'
export type WakeState = 'off' | 'armed' | 'checking' | 'open'
export type WakeFeedback =
  | { kind: 'hearing' | 'silent' | 'weak' | 'short' | 'long' | 'different' }
  | { kind: 'miss'; percent: number; required: number }
export type WakeCheck = (clip: Int16Array, signal: AbortSignal) => Promise<number>
export interface VoiceSessionHooks extends VoiceHooks {
  lost(message?: string, reason?: CallReason): void
  checkWindow?(): void
  preparing?(message: string): void
  modelProgress?(progress: Progress): void
  /** A private dialog or an ineligible surface discards the pre-roll. */
  blocked?(): boolean
  /** Ignore frames while an in-flight local recognizer owns the current turn. */
  busy?(): boolean
  /** A complete utterance was dropped because its speaker was not the enrolled
   * owner (or could not be verified). `score` is the best cosine similarity
   * when it could be computed. */
  filtered?(score?: number, cause?: RetryCause): void
  /** Local, rate-limited response. Never expose voiceprint scores or audio. */
  retry?(hint: RetryHint): void
  /** Only for local recognizers whose final output stays on this machine. */
  localOnly?: boolean
  /** Local streaming draft for the current utterance; never submitted to DSH.
   * Opt in separately from the identity gate used for final transcripts. */
  companionDraft?: boolean
  partial?(text: string): void
  /** Invalidate all pending worker and worklet frames. */
  invalidate?(): void
  wake?(state: WakeState, detected?: boolean): void
  /** Only a natural end of an open listening window, never a privacy reset. */
  standby?(signal: AbortSignal): void
  /** Optional text notification for an existing official call. No microphone data. */
  detect?(word: string, progress: (state: WakeResponse) => void): boolean
  feedback?(value: WakeFeedback): void
}

/** Two distinct segmentation buffers. Only a fresh utterance on the open
 * path may reach ASR, streaming callbacks or the interruption controller. */
export class VoiceGate {
  playback?: Playback
  #waiting = false
  #heard = 0
  #listen: SpeechSegments
  #keyword: SpeechSegments
  #settings: AudioSettings
  #model?: FrameModel
  #check: WakeCheck
  #hooks: VoiceSessionHooks
  #key?: AbortController
  #state: WakeState
  #expiry?: ReturnType<typeof setTimeout>
  #due = 0
  #engaged = false
  #blocked = false
  #closed = false
  #announced = false
  #standby?: AbortController
  #idle = 0
  #audible = 0
  #lastFeedback?: WakeFeedback['kind']
  constructor(settings: AudioSettings, hooks: VoiceSessionHooks, check: WakeCheck, model?: FrameModel) {
    this.#settings = { ...settings }
    this.#model = model
    this.#hooks = hooks
    this.#check = check
    this.#state = settings.wake === 'off' ? 'off' : 'armed'
    this.#listen = new SpeechSegments(
      {
        ...hooks,
        start: () => {
          clearTimeout(this.#expiry)
          hooks.start()
        },
        noise: () => {
          this.#schedule()
          hooks.noise()
        },
        utterance: (clip, voicedSamples) => {
          this.#schedule()
          hooks.utterance(clip, voicedSamples)
        },
      },
      settings,
      model,
    )
    this.#keyword = new SpeechSegments(
      {
        start: () => this.#feedback({ kind: 'hearing' }),
        noise: () => this.#feedback({ kind: 'short' }),
        maxFrames: 220,
        utterance: (clip) => {
          // Too long or truncated can never be a wake event.
          if (clip.length >= 220 * 320) {
            clip.fill(0)
            this.#feedback({ kind: 'long' })
          } else void this.#recognize(clip)
        },
      },
      { ...settings, endMs: 340 },
      model,
      'keyword',
    )
  }
  get state() {
    return this.#state
  }
  /** Mark this voice connection once, even if it started muted. Subsequent
   * turns, wake transitions and timeouts must not replay a connect cue. */
  connected(audible = true) {
    if (this.#closed || this.#announced) return false
    this.#announced = true
    if (!audible || !this.#settings.connectChime || this.#hooks.blocked?.() || this.#hooks.busy?.())
      return false
    return playConnectionTone(this.playback)
  }
  get speaking() {
    return this.#listen.speaking || this.#keyword.speaking
  }
  get engaged() {
    return this.#engaged
  }
  #change(value: WakeState, detected = false) {
    if (this.#closed || value === this.#state) return
    this.#standby?.abort()
    this.#state = value
    this.#idle = this.#audible = 0
    this.#lastFeedback = undefined
    this.#hooks.wake?.(value, detected)
  }
  #feedback(value: WakeFeedback) {
    if (this.#closed || this.#state !== 'armed') return
    if (value.kind === 'hearing') this.#standby?.abort()
    this.#idle = this.#audible = 0
    if (value.kind === this.#lastFeedback) return
    this.#lastFeedback = value.kind
    this.#hooks.feedback?.(value)
  }
  #monitor(pcm: Int16Array) {
    if (!this.#hooks.feedback || this.#keyword.speaking) return
    this.#idle++
    let sum = 0
    for (const v of pcm) sum += v * v
    if (sum > pcm.length * 28 * 28) this.#audible++
    if (this.#idle >= 75 && this.#audible >= 7) this.#feedback({ kind: 'weak' })
    else if (this.#idle >= 300) this.#feedback({ kind: 'silent' })
  }
  #open(quiet: boolean, detected = true) {
    this.#hooks.invalidate?.()
    this.#heard = 0
    this.#keyword.reset()
    this.#listen.reset()
    this.#listen.setQuietSpeaker(quiet)
    this.#change('open', detected)
    this.#schedule()
  }
  /** Explicit user action on a live call. Discard all pre-click audio. */
  wakeNow() {
    if (this.#closed || this.#state !== 'armed' || this.#hooks.blocked?.() || this.#hooks.busy?.())
      return false
    this.#model?.reset()
    this.#open(false, false)
    return true
  }
  /** The local assistant can stay interruptible through a long answer.
   * This never opens a sleeping gate or extends another microphone session. */
  setEngaged(active: boolean) {
    if (this.#closed || this.#engaged === active) return
    this.#engaged = active
    if (active) {
      this.#standby?.abort()
      clearTimeout(this.#expiry)
    } else if (!this.speaking) this.#schedule()
  }
  #schedule() {
    clearTimeout(this.#expiry)
    if (this.#engaged) return
    if (this.#state !== 'open' || this.#closed) return
    const ms = this.#settings.awakeSeconds * 1000
    this.#due = performance.now() + ms
    this.#expiry = setTimeout(() => this.#expire(), ms)
  }
  #expire() {
    if (this.#closed || this.#engaged || this.#state !== 'open' || this.speaking) return
    this.reset()
    if (
      !this.#hooks.standby ||
      !this.#settings.standbyReply ||
      this.#closed ||
      this.#engaged ||
      this.#hooks.blocked?.() ||
      this.#hooks.busy?.()
    )
      return
    this.#standby = new AbortController()
    this.#hooks.standby(this.#standby.signal)
  }
  async #recognize(clip: Int16Array) {
    const key = (this.#key = new AbortController())
    const erase = () => {
      clip.fill(0)
    }
    key.signal.addEventListener('abort', erase, { once: true })
    this.#hooks.invalidate?.()
    this.#change('checking')
    try {
      const { audio, quiet } =
        this.#settings.wake === 'windows' ? prepareKeyword(clip) : { audio: clip, quiet: false }
      const score = await this.#check(audio, key.signal)
      if (this.#closed || key.signal.aborted || this.#key !== key) return
      this.#key = undefined
      this.#model?.reset()
      if (!Number.isFinite(score) || score < 0 || score > 1) throw Error()
      const blocked = !!this.#hooks.blocked?.()
      if (blocked || score * 100 < this.#settings.threshold) {
        this.#change('armed')
        if (!blocked)
          this.#feedback({
            kind: 'miss',
            percent: Math.floor(score * 100),
            required: this.#settings.threshold,
          })
        return
      }
      this.#open(quiet)
    } catch {
      if (!key.signal.aborted && !this.#closed) {
        this.close()
        this.#hooks.lost('本机唤醒检测不可用，已停止收音。请检查唤醒模型。')
      }
    } finally {
      key.signal.removeEventListener('abort', erase)
      erase()
    }
  }
  /** Check on both sides of asynchronous local inference. */
  accepts() {
    if (this.#closed) return false
    if (this.#hooks.blocked?.()) {
      if (!this.#blocked) this.reset()
      this.#blocked = true
      return false
    }
    this.#blocked = false
    if (this.#state === 'checking') return false
    if (this.#hooks.busy?.()) {
      if (!this.#waiting) this.reset(false)
      this.#waiting = true
      return false
    }
    this.#waiting = false
    if (
      !this.#engaged &&
      this.#state === 'open' &&
      !this.#listen.speaking &&
      performance.now() >= this.#due
    ) {
      this.#expire()
      return false
    }
    return true
  }
  write(pcm: Int16Array, info?: Analysis) {
    if (!this.accepts()) {
      pcm.fill(0)
      return
    }
    if (this.#state !== 'armed') {
      this.#listen.write(pcm, info)
      return
    }
    if (this.#settings.wake !== 'sherpa') {
      this.#monitor(pcm)
      this.#keyword.write(pcm)
      return
    }
    // No pre-roll, ASR, HTTP or Opus path while waiting for Zipformer.
    try {
      if (!info) throw Error('缺少离线唤醒结果')
      if (info.keyword) {
        this.#model?.reset()
        this.#open(false)
      } else if (info.early || info.voice) {
        this.#heard = 37
        this.#feedback({ kind: 'hearing' })
      } else if (this.#heard > 0) {
        if (--this.#heard === 0) this.#feedback({ kind: 'different' })
      } else this.#monitor(pcm)
    } finally {
      pcm.fill(0)
    }
  }
  /** An explicit privacy boundary invalidates a pending match and any buffered onset. */
  reset(rearm = true) {
    this.#reset(rearm, false)
  }
  /** Crossing an occlusion must not refresh an existing wake deadline. */
  suspendInput() {
    this.#reset(false, this.#state === 'open' && !this.#listen.speaking)
  }
  #reset(rearm: boolean, preserveDeadline: boolean) {
    if (this.#closed) return
    this.#standby?.abort()
    this.#hooks.invalidate?.()
    this.#heard = 0
    this.#key?.abort()
    this.#key = undefined
    this.#listen.reset()
    this.#keyword.reset()
    this.#model?.reset()
    this.#idle = this.#audible = 0
    this.#lastFeedback = undefined
    if (preserveDeadline) return
    clearTimeout(this.#expiry)
    if (this.#settings.wake !== 'off' && (rearm || this.#state === 'checking')) this.#change('armed')
    else this.#schedule()
  }
  close() {
    if (this.#closed) return
    this.#closed = true
    this.#standby?.abort()
    clearTimeout(this.#expiry)
    this.#key?.abort()
    this.#key = undefined
    this.#listen.reset()
    this.#keyword.reset()
    this.#model?.close()
  }
}
