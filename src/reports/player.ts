// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { current } from '../locale/current.ts'
import { cue, reportText } from '../locale/report.ts'
import { Downlink, Uplink } from '../audio/codec.ts'
import { typedAudio } from '../audio/typed.ts'
import type { Playback } from '../audio/playback.ts'
import type { BrowserEvent } from '../native.ts'
import type { AudioFormat } from '../device/session.ts'

export type ReportHooks = {
  running?(active: boolean): void
  ready(): boolean
  playback(): Playback | undefined
  state(phase: 'waiting' | 'speaking' | 'ready'): void
  message?(text: string): void
}

type Channel = {
  start(): Promise<boolean>
  send(op: 'opus' | 'finish', data?: string): Promise<boolean>
  end(interrupted: boolean): void
}
export class ReportPlayer {
  #life = new AbortController()
  #timer?: ReturnType<typeof setTimeout>
  #encoder?: Uplink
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
      const locale = current()
      let pcm = await typedAudio(cue(locale), signal)
      if (typeof pcm === 'string' && locale !== 'zh' && !signal.aborted)
        pcm = await typedAudio(cue(locale, true), signal)
      if (typeof pcm === 'string') return this.finish(false)
      try {
        if (signal.aborted) return
        if (!this.#hooks.ready() || document.hidden) return this.finish(true)
        this.#started = true
        this.#hooks.state('waiting')
        if (!(await this.#channel.start()) || signal.aborted) return this.finish(false)
        const encoder = (this.#encoder = new Uplink(
          async (data) => {
            if (!(await this.#channel.send('opus', data))) throw Error()
          },
          () => this.finish(false),
        ))
        for (let i = 0; i < pcm.length; i += 320) encoder.write(pcm.subarray(i, i + 320))
        await encoder.finish()
        if (!signal.aborted && !(await this.#channel.send('finish'))) this.finish(false)
      } finally {
        pcm.fill(0)
      }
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
    this.#encoder?.close()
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
