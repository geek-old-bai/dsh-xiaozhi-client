// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { readSettings } from '../audio/settings.ts'
import type { Playback } from '../audio/playback.ts'
import { current } from '../locale/current.ts'
import { speech } from '../voice-client.ts'
import { taskReports } from './client.ts'

interface Hooks {
  announce?(serial: number): boolean
  ready(): Playback | undefined
  get(after: number): Promise<{ serial: number; text?: string } | undefined>
  reading(active: boolean): void
  notice(message: string): void
}

/** Receipts are local output only. No connection to Opus encoding or MCP acknowledgement. */
export class LocalReadout {
  #latest = 0
  #done = 0
  #localOnly = 0
  fallback(serial: number) {
    if (!this.#enabled() || serial !== this.#done) return
    this.#localOnly = serial
    this.#done = serial - 1
    this.schedule()
  }
  #timer?: ReturnType<typeof setTimeout>
  #run?: AbortController
  #hooks: Hooks
  #signal: AbortSignal
  playing = false

  constructor(signal: AbortSignal, hooks: Hooks) {
    this.#hooks = hooks
    this.#signal = signal
    const off = taskReports.subscribe(() => {
      if (!this.#enabled()) this.cancel(true)
    })
    signal.addEventListener(
      'abort',
      () => {
        off()
        this.cancel(true)
      },
      { once: true },
    )
  }
  #enabled() {
    return !this.#signal.aborted && taskReports.mode() === 'client' && taskReports.localReadout()
  }
  pending(serial: number) {
    if (serial <= this.#latest) return
    this.#latest = serial
    if (!this.#enabled()) this.#done = serial
    else this.schedule()
  }
  cancel(skip = false) {
    clearTimeout(this.#timer)
    this.#timer = undefined
    if (skip) this.#done = this.#latest
    const run = this.#run
    this.#run = undefined
    run?.abort()
    if (this.playing) {
      this.playing = false
      this.#hooks.reading(false)
    }
  }
  schedule() {
    if (this.#run || this.#timer || this.#done >= this.#latest || !this.#enabled()) return
    this.#timer = setTimeout(() => {
      this.#timer = undefined
      if (!this.#enabled()) return
      const output = this.#hooks.ready()
      if (!output) return this.schedule()
      const run = new AbortController()
      this.#run = run
      void this.#read(run, output)
    }, 750)
  }
  async #read(run: AbortController, output: Playback) {
    const signal = run.signal
    let attempt = this.#latest
    try {
      const item = await this.#hooks.get(this.#done)
      if (signal.aborted) return
      if (!item) throw Error()
      attempt = item.serial
      if (!item.text) {
        this.#done = item.serial
        return
      }
      if (!this.#enabled() || this.#hooks.ready() !== output) return
      if (item.serial !== this.#localOnly && this.#hooks.announce?.(item.serial)) {
        this.#done = item.serial
        return
      }
      const locale = current()
      if (locale !== 'zh' && locale !== 'en') throw Error()
      const voice = readSettings(window.localStorage).localVoice
      const result = await speech(
        {
          op: 'speak',
          language: locale === 'zh' ? 'zh-CN' : 'en-US',
          text:
            item.text.length > 160
              ? item.text.slice(0, 159).replace(/[\uD800-\uDBFF]$/, '') + '…'
              : item.text,
          ...(voice === 'kokoro' ? { engine: 'kokoro' } : {}),
        },
        signal,
      )
      if (signal.aborted) return
      if (!result.ok || !result.data) throw Error()
      const bytes = Uint8Array.from(atob(result.data), (c) => c.charCodeAt(0))
      const buffer = await output.context.decodeAudioData(bytes.buffer)
      if (signal.aborted || !this.#enabled() || this.#hooks.ready() !== output) return
      const source = output.context.createBufferSource()
      source.buffer = buffer
      source.connect(output.bus)
      await new Promise<void>((resolve, reject) => {
        const stop = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', stop)
          source.onended = null
          try {
            source.stop()
          } catch {}
          source.disconnect()
          resolve()
        }
        const timer = setTimeout(stop, Math.ceil(buffer.duration * 1000) + 1500)
        signal.addEventListener('abort', stop, { once: true })
        source.onended = stop
        try {
          source.start()
          // Never replay an interrupted announcement. It is still available over MCP.
          this.#done = item.serial
          this.playing = true
          this.#hooks.reading(true)
        } catch (error) {
          reject(error)
          stop()
        }
      })
    } catch {
      if (!signal.aborted) {
        this.#done = attempt
        this.#hooks.notice('本机朗读不可用，回执仍可向小智查询。')
      }
    } finally {
      if (this.#run === run) {
        this.cancel()
        this.schedule()
      }
    }
  }
}
