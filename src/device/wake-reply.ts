// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { Downlink } from '../audio/codec.ts'
import type { Playback } from '../audio/playback.ts'
import type { BrowserEvent } from '../native.ts'
import type { AudioFormat } from './session.ts'

/** A text-only wake has no ASR, assistant, tools, or recorder. Only audible
 * decoded audio counts as a reply. A server sending just tts/start does not. */
export const wakeReplyMs = 2200
export class WakeReply {
  #player?: Downlink
  #timer: ReturnType<typeof setTimeout>
  #closed = false
  #draining = false
  #format: AudioFormat
  #playback?: Playback
  #finish: (fallback: boolean, abort: boolean) => void
  #enabled: () => boolean
  #playing: () => void
  constructor(
    format: AudioFormat,
    playback: Playback | undefined,
    enabled: () => boolean,
    finish: (fallback: boolean, abort: boolean) => void,
    playing: () => void,
  ) {
    this.#format = format
    this.#playback = playback
    this.#enabled = enabled
    this.#finish = finish
    this.#playing = playing
    this.#timer = setTimeout(() => {
      if (!this.#player?.audible) this.fail()
      else this.#timer = setTimeout(() => this.fail(), 6500)
    }, wakeReplyMs)
  }
  fail() {
    if (!this.#closed) this.#finish(!this.#player?.audible, true)
  }
  receive(event: BrowserEvent) {
    if (this.#closed || this.#draining) return
    if (!this.#enabled()) return this.#finish(false, true)
    try {
      if (event.type === 'speaking') {
        if (event.active) {
          this.#player ??= new Downlink(
            this.#format.sampleRate,
            this.#format.frameMs,
            () => this.fail(),
            this.#playback,
            () => {
              if (!this.#closed && this.#enabled()) this.#playing()
            },
          )
        } else {
          this.#draining = true
          void this.#drain()
        }
      } else if (event.type === 'audio') this.#player?.read(event.data)
    } catch {
      this.fail()
    }
  }
  async #drain() {
    try {
      await this.#player?.drain()
      if (!this.#closed) this.#finish(!this.#player?.audible, false)
    } catch {
      this.fail()
    }
  }
  close() {
    if (this.#closed) return
    this.#closed = true
    clearTimeout(this.#timer)
    this.#player?.close()
    this.#player = undefined
  }
}
