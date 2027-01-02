// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { Analysis } from './protocol.ts'
import type { FrameModel } from './webrtc.ts'
import { defaults, type AudioSettings } from './settings.ts'

export const sampleRate = 16000
export const frameSize = 320
const preRoll = 13
const ending = 16
const maxFrames = 225
export type VoiceHooks = {
  start: () => void
  sustained?: () => void
  /** Keep the full audio for recognition, but count only VAD-confirmed speech
   * when applying duration-sensitive speaker checks. */
  utterance: (pcm: Int16Array, voicedSamples?: number) => void
  noise: () => void
  /** Optional streaming consumer gets the pre-roll and each new frame exactly once. */
  stream?: (pcm: Int16Array) => void
  maxFrames?: number
  endFrames?: number
  /** Keep extra echo-cancelled leading frames only around local playback. */
  preserveBargeIn?: boolean
}

/** 20 ms, mono 16-bit frames. A voice onset only changes the indicator. Intent acceptance happens after ASR. */
export class SpeechSegments {
  #recent: Int16Array[] = []
  #voice: Int16Array[] = []
  #hits = 0
  #gap = 0
  #strong = 0
  #noise = 0.003
  #hooks: VoiceHooks
  #model?: FrameModel
  #start: number
  #hold: number
  #gain: number
  #ending: number
  #keyword: boolean
  #quietSpeaker = false
  #neural: boolean
  #early = 0
  #recentPlayback = 0
  constructor(
    hooks: VoiceHooks,
    config: Readonly<AudioSettings> = defaults,
    model?: FrameModel,
    purpose: 'voice' | 'keyword' = 'voice',
  ) {
    this.#hooks = hooks
    this.#keyword = purpose === 'keyword'
    // Older phrase engines have their own local-only, soft segmentation.
    this.#neural = !this.#keyword && config.vad === 'silero'
    this.#model = model
    this.#start = config.onsetMs / 20
    this.#hold = Math.max(8, this.#start + 1)
    this.#gain = 2 ** ((50 - config.sensitivity) / 32)
    this.#ending = config.endMs / 20 || hooks.endFrames || ending
  }
  get speaking() {
    return this.#voice.length > 0
  }
  /** A matched quiet phrase can indicate a distant mic. Adjust the detector
   * for this wake interval only. Never amplify the outgoing audio. */
  setQuietSpeaker(value: boolean) {
    this.#quietSpeaker = value
  }
  /** Takes ownership of each frame. Stream callbacks must copy what they retain. */
  write(pcm: Int16Array, info?: Analysis) {
    if (pcm.length !== frameSize) throw Error('音频帧必须为 20 毫秒')
    if (this.#neural) {
      if (!info) {
        pcm.fill(0)
        throw Error('缺少本机人声检测结果')
      }
      this.#silero(pcm, info)
      return
    }
    let energy = 0
    for (const value of pcm) energy += (value / 32768) ** 2
    const rms = Math.sqrt(energy / frameSize)
    const soft = this.#keyword || this.#quietSpeaker
    const ambient = soft ? Math.max(0.0026, this.#noise * 2.25) : Math.max(0.0105, this.#noise * 3.4)
    const gate = this.#gain * (this.#model ? 0.0025 : Math.min(0.055, ambient))
    const speech = this.#model?.detect(pcm) ?? true
    if (!this.#voice.length) {
      this.#recent.push(pcm)
      if (this.#recent.length > Math.max(soft ? 18 : preRoll, this.#start + 8))
        this.#recent.shift()?.fill(0)
      this.#hits = speech && rms > gate ? this.#hits + 1 : Math.max(0, this.#hits - (soft ? 0.5 : 1))
      if (rms < gate) this.#noise = this.#noise * 0.97 + rms * 0.03
      if (this.#hits < this.#start) return
      this.#voice = this.#recent
      this.#recent = []
      this.#strong = this.#start
      this.#hooks.start()
      if (this.#hooks.stream) for (const frame of this.#voice) this.#hooks.stream(frame)
      return
    }
    this.#voice.push(pcm)
    this.#hooks.stream?.(pcm)
    if (speech && rms > gate * 0.73) {
      this.#gap = 0
      this.#strong++
      if (this.#strong === this.#hold) this.#hooks.sustained?.()
    } else this.#gap++
    // A short first half (“你好”) often has a pause before the name.
    // Give only that prefix 540 ms. A full phrase keeps the fast 340 ms end.
    const end = this.#keyword && this.#voice.length - this.#gap <= 45 ? 27 : this.#ending
    if (this.#gap < end && this.#voice.length < (this.#hooks.maxFrames ?? maxFrames)) return
    this.#finish()
  }
  #silero(pcm: Int16Array, info: Analysis) {
    if (!this.#voice.length) {
      // Silero's min duration is already part of the decision. Keep enough
      // pre-roll to retain the first syllable, without a second RMS threshold.
      this.#recent.push(pcm)
      if (this.#hooks.preserveBargeIn)
        this.#recentPlayback = info.render ? 85 : Math.max(0, this.#recentPlayback - 1)
      const cap = this.#recentPlayback ? 85 : 45
      while (this.#recent.length > cap) this.#recent.shift()?.fill(0)
      this.#early = info.early ? Math.min(this.#early + 1, 28) : 0
      if (!info.voice) return
      let keep = Math.max(24, this.#early + 17)
      // During simultaneous speech Silero may confirm late. Walk back
      // through the filtered onset, stopping after 240 ms of near silence.
      // Never let this extend across an idle, wake or mute boundary.
      if (this.#recentPlayback) {
        let quiet = 0
        for (let i = this.#recent.length - keep - 1; i >= 0; i--) {
          if (this.#recent[i].some((v) => Math.abs(v) > 120)) quiet = 0
          else if (++quiet >= 12) break
          keep++
        }
      }
      while (this.#recent.length > keep) this.#recent.shift()?.fill(0)
      this.#voice = this.#recent
      this.#recent = []
      this.#strong = 1
      this.#hooks.start()
      for (const frame of this.#voice) this.#hooks.stream?.(frame)
      this.#hooks.sustained?.()
      return
    }
    this.#voice.push(pcm)
    if (info.voice) this.#strong++
    const full = this.#voice.length >= (this.#hooks.maxFrames ?? maxFrames)
    if (!info.voice && ++this.#gap < this.#ending && !full) return
    // Buffer a short pause locally. Restore a resumed syllable only after
    // fresh VAD confirmation, otherwise send silence for the trailing gap.
    const from = this.#voice.length - this.#gap - (info.voice ? 1 : 0)
    for (let i = from; i < this.#voice.length; i++) {
      const frame = this.#voice[i]
      if (!info.voice || i < this.#voice.length - 24) frame.fill(0)
      this.#hooks.stream?.(frame)
    }
    this.#gap = 0
    if (!info.voice || full) this.#finish()
  }
  #finish() {
    const frames = this.#voice
    if (!this.#neural && this.#strong < this.#hold) {
      this.reset()
      this.#hooks.noise()
      return
    }
    const clip = new Int16Array(frames.length * frameSize)
    const voicedSamples = this.#strong * frameSize
    for (const [i, frame] of frames.entries()) clip.set(frame, i * frameSize)
    this.reset()
    this.#hooks.utterance(clip, voicedSamples)
  }
  reset() {
    for (const frame of this.#recent) frame.fill(0)
    for (const frame of this.#voice) frame.fill(0)
    this.#hits = 0
    this.#early = 0
    this.#recentPlayback = 0
    this.#gap = 0
    this.#strong = 0
    this.#recent = []
    this.#voice = []
  }
}
