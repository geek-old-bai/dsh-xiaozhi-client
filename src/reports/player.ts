// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { current } from '../locale/current.ts'
import { reportText } from '../locale/report.ts'
import { Downlink } from '../audio/codec.ts'
import type { Playback } from '../audio/playback.ts'
import type { BrowserEvent } from '../native.ts'
import type { AudioFormat } from '../device/session.ts'

export type ReportHooks = {
  ready(): boolean
  playback(): Playback | undefined
  state(phase: 'waiting' | 'speaking' | 'ready'): void
  message?(text: string): void
}

type Channel = {
  start(): Promise<boolean>
  end(interrupted: boolean): void
}
export class ReportPlayer {
  #life = new AbortController()
  #timer?: ReturnType<typeof setTimeout>
  #player?: Downlink
  #read = false
  #format: AudioFormat
  #hooks: ReportHooks
  #channel: Channel
  #started = false
  #draining = false
  constructor(hooks: ReportHooks, format: AudioFormat, channel: Channel) {
    this.#format = format
    this.#hooks = hooks
    this.#channel = channel
  }
  async run() {
    const { signal } = this.#life
    this.#timer = setTimeout(() => this.finish(false), 22000)
    try {
      if (signal.aborted) return
      if (!this.#hooks.ready() || document.hidden) return this.finish(true)
      this.#started = true
      this.#hooks.state('waiting')
      if (!(await this.#channel.start())) this.finish(false)
    } catch {
      this.finish(false)
    }
  }
  receive(event: BrowserEvent, read: boolean) {
    if (this.#life.signal.aborted || this.#draining) return
    this.#read ||= read
    try {
      if (event.type === 'speaking' && !event.active) {
        this.#draining = true
        void (this.#player?.drain() ?? Promise.resolve()).then(
          () => this.finish(false),
          () => this.finish(false),
        )
      } else if (event.type === 'audio' && this.#read) {
        if (!this.#player) {
          this.#player = new Downlink(
            this.#format.sampleRate,
            this.#format.frameMs,
            () => this.finish(false),
            this.#hooks.playback(),
          )
          this.#hooks.state('speaking')
        }
        this.#player.read(event.data)
      }
    } catch {
      this.finish(false)
    }
  }
  finish(interrupted = true) {
    if (this.#life.signal.aborted) return
    this.#life.abort()
    clearTimeout(this.#timer)
    const audible = this.#player?.audible
    this.#player?.close()
    this.#channel.end(interrupted)
    if (this.#started) this.#hooks.state('ready')
    if (!interrupted)
      this.#hooks.message?.(
        audible
          ? reportText(current(), '小智已播报任务回执。')
          : this.#read
            ? reportText(current(), '小智已读取回执，未收到语音。')
            : reportText(current(), '小智未读取回执，请在 DSH 查看结果。'),
      )
  }
}
