// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { BrowserEvent, NativeResult } from '../native.ts'
import { voicePost, voiceMessage, VoiceRequestError } from '../voice-client.ts'
import {
  DEVICE_PATH,
  DEVICE_TAG,
  isRecord,
  plainAudio,
  validWakeWord,
  type VoiceOperation,
  type VoiceTarget,
} from '../voice-contract.ts'
import type { WakeResponse } from '../audio/gate.ts'
import { WakeReply } from './wake-reply.ts'
import type { Playback } from '../audio/playback.ts'
import type { AudioFormat, Status } from './session.ts'

class ProtocolError extends Error {}

function statusOf(input: unknown): Status | undefined {
  if (
    !isRecord(input) ||
    input.type !== 'state' ||
    typeof input.message !== 'string' ||
    input.message.length > 140
  )
    return
  const { phase, message, format } = input
  if (phase === 'ready') {
    if (
      !isRecord(format) ||
      typeof format.sampleRate !== 'number' ||
      ![16000, 24000, 48000].includes(format.sampleRate) ||
      typeof format.frameMs !== 'number' ||
      ![10, 20, 40, 60].includes(format.frameMs)
    )
      return
    return {
      type: 'state',
      phase,
      message,
      format: { sampleRate: format.sampleRate, frameMs: format.frameMs },
    }
  }
  if (
    phase === 'offline' ||
    phase === 'ota' ||
    phase === 'connecting' ||
    phase === 'hello' ||
    phase === 'retrying' ||
    phase === 'error'
  )
    return {
      type: 'state',
      phase,
      message,
      ...(phase === 'error' && input.failure === 'socket' ? { failure: 'socket' as const } : {}),
    }
  return
}

function eventOf(input: unknown): BrowserEvent | undefined {
  if (!isRecord(input)) return
  switch (input.type) {
    case 'catalog':
      // Directory size is a version hint, never an authorization check.
      return typeof input.count === 'number' &&
        Number.isSafeInteger(input.count) &&
        input.count > 0 &&
        input.count <= 128
        ? { type: 'catalog', count: input.count }
        : undefined
    case 'state':
      return statusOf(input)
    case 'ended':
      return { type: 'ended' }
    case 'audio':
      return plainAudio(input.data, 5464) ? { type: 'audio', data: input.data } : undefined
    case 'speaking':
      return typeof input.active === 'boolean' ? { type: 'speaking', active: input.active } : undefined
    case 'caption':
      return (input.speaker === 'device' || input.speaker === 'child') &&
        typeof input.text === 'string' &&
        input.text.length <= 512
        ? { type: 'caption', speaker: input.speaker, text: input.text }
        : undefined
    default:
      return
  }
}

/** One panel and one short-lived host connection. No device identifier or credential in the renderer. */
export class DevicePort {
  #controller = new AbortController()
  #key = crypto.randomUUID()
  #counter = 0
  #active = 0
  #queue = Promise.resolve()
  #emit: (event: BrowserEvent) => void
  #started = false
  #wakeFormat?: AudioFormat
  #wake?: WakeReply
  constructor(emit: (event: BrowserEvent) => void) {
    this.#emit = emit
  }
  get closed() {
    return this.#controller.signal.aborted
  }
  #post(message: object, timeout = 10000) {
    return voicePost(
      DEVICE_PATH,
      DEVICE_TAG,
      { ...message, key: this.#key },
      this.#controller.signal,
      timeout,
    )
  }
  async connect(target: VoiceTarget): Promise<NativeResult> {
    if (this.#started || this.closed) return { ok: false }
    this.#started = true
    try {
      const reply = await this.#post({ op: 'connect', target }, 28000)
      const status = statusOf(reply.status)
      if (this.closed) return { ok: false }
      if (!reply.ok || status?.phase !== 'ready') {
        void this.disconnect()
        return {
          ok: false,
          activationRequired: target.kind === 'official' && reply.activationRequired === true,
          message:
            typeof reply.message === 'string' && reply.message.length <= 140
              ? reply.message
              : '未能连接小智。',
        }
      }
      if (target.kind === 'official' && reply.wakeText === true) this.#wakeFormat = status.format
      this.#emit(status)
      void this.#receive()
      return { ok: true, status }
    } catch (error) {
      if (
        error instanceof VoiceRequestError &&
        typeof error.fault === 'number' &&
        [400, 401, 403, 404, 405, 415, 429].includes(error.fault)
      )
        this.#started = false
      void this.disconnect()
      return { ok: false, message: voiceMessage(error) }
    }
  }
  async #receive() {
    let retries = 0
    try {
      while (!this.closed) {
        let result: Record<string, unknown>
        try {
          result = await this.#post({ op: 'next' }, 14000)
          retries = 0
        } catch (error) {
          if (this.closed) return
          // Retry only an idempotent receive. Never resend audio, a tool result or a task.
          if (
            error instanceof VoiceRequestError &&
            ['transport', 408, 429, 500, 502, 503, 504].includes(error.fault) &&
            retries < 2
          ) {
            await new Promise<void>((r) => setTimeout(r, [180, 520][retries++]))
            continue
          }
          throw error
        }
        if (!result.ok)
          throw new ProtocolError(
            result.fault === 'overflow'
              ? '语音缓冲已满。请关闭多余的窗口后再试。'
              : result.fault === 'expired'
                ? '小智面板长时间没有响应，设备已断开。请重新连接。'
                : 'DSH 里的设备会话已失效。请重新连接，若仍失败，请保存画作并从「应用 → 退出」重启 DSH。',
          )
        if (!Array.isArray(result.events) || result.events.length > 40)
          throw new VoiceRequestError(DEVICE_PATH, 'response')
        for (const frame of result.events) {
          if (this.closed) return
          if (!isRecord(frame) || !Number.isSafeInteger(frame.turn))
            throw new VoiceRequestError(DEVICE_PATH, 'response')
          if (frame.turn !== 0 && frame.turn !== this.#active) continue
          const event = eventOf(frame.event)
          // Wake responses cannot feed STT, the chat transcript, or an MCP action.
          if (frame.turn && this.#wake) {
            if (event) this.#wake.receive(event)
            continue
          }
          if (!event) throw new VoiceRequestError(DEVICE_PATH, 'response')
          if (!frame.turn && event.type !== 'state' && event.type !== 'ended' && event.type !== 'catalog')
            continue
          if (event.type === 'state' && event.phase !== 'ready') {
            this.#clearWake()
            this.#active = 0
          }
          this.#emit(event)
          if (
            event.type === 'ended' ||
            (event.type === 'state' && (event.phase === 'offline' || event.phase === 'error'))
          ) {
            void this.disconnect()
            return
          }
        }
      }
    } catch (error) {
      if (!this.closed) {
        const message =
          error instanceof ProtocolError
            ? error.message
            : error instanceof VoiceRequestError
              ? voiceMessage(error)
              : '小智面板处理设备消息时出错，请保存画作并从「应用 → 退出」重启 DSH。'
        const transient =
          error instanceof VoiceRequestError && ['transport', 408, 500, 502, 503, 504].includes(error.fault)
        try {
          this.#emit({
            type: 'state',
            phase: 'error',
            message,
            ...(transient ? { failure: 'bridge' as const } : {}),
          })
        } finally {
          void this.disconnect()
        }
      }
    }
  }
  /** Called only by a live, locally matched wake. Older hosts fall back without a POST. */
  detect(
    word: string,
    playback: Playback | undefined,
    progress: (state: WakeResponse) => void,
    enabled = () => true,
  ) {
    if (this.closed || !this.#wakeFormat || !validWakeWord(word) || this.#active || !enabled()) return false
    this.#active = ++this.#counter
    const wake: WakeReply = new WakeReply(
      this.#wakeFormat,
      playback,
      enabled,
      (acknowledge, abort) => {
        if (this.#wake !== wake) return
        this.#clearWake()
        if (abort) void this.send('abort')
        else this.#active = 0
        if (!this.closed && enabled()) progress(acknowledge ? 'fallback' : 'voiced')
      },
      () => {
        if (this.#wake === wake && !this.closed) progress('playing')
      },
    )
    this.#wake = wake
    void this.#enqueue('detect', word).then((res) => {
      if (!res.ok && this.#wake === wake) wake.fail()
    })
    return true
  }
  #clearWake() {
    this.#wake?.close()
    this.#wake = undefined
  }
  cancelWake() {
    if (!this.#wake) return false
    void this.send('abort')
    return true
  }
  /** Serialize control and Opus. Interrupting invalidates stale queued frames immediately. */
  send(op: VoiceOperation, data?: string): Promise<NativeResult> {
    if (this.closed) return Promise.resolve({ ok: false })
    if (op === 'listen') {
      if (this.#active) void this.send('abort')
      this.#active = ++this.#counter
    }
    if (op === 'abort') this.#clearWake()
    else if (this.#wake) return Promise.resolve({ ok: false })
    return this.#enqueue(op, data)
  }
  #enqueue(op: VoiceOperation | 'detect', data?: string): Promise<NativeResult> {
    const turn = this.#active
    if (!turn) return Promise.resolve({ ok: op === 'abort' })
    if (op === 'abort') this.#active = 0
    const perform = async (): Promise<NativeResult> => {
      if (this.closed || (op !== 'abort' && turn !== this.#active)) return { ok: false }
      try {
        const extra =
          op === 'opus'
            ? { data }
            : op === 'detect'
              ? { word: data }
              : op === 'abort' && this.#wakeFormat && data === 'wake_word_detected'
                ? { reason: data }
                : {}
        const response = await this.#post({ op, turn, ...extra }, op === 'detect' ? 1800 : undefined)
        return { ok: response.ok === true && !this.closed }
      } catch {
        return { ok: false }
      }
    }
    const result = this.#queue.then(perform)
    this.#queue = result.then(() => {})
    return result
  }
  /** Mark a naturally drained turn finished without sending an unnecessary abort. */
  drained() {
    if (!this.#wake) this.#active = 0
  }
  async disconnect() {
    if (this.closed) return
    this.#controller.abort()
    this.#clearWake()
    this.#active = 0
    if (this.#started)
      await voicePost(
        DEVICE_PATH,
        DEVICE_TAG,
        { op: 'disconnect', key: this.#key },
        undefined,
        4000,
        true,
      ).catch(() => {})
  }
}
