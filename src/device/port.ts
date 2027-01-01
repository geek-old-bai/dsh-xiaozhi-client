// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { current, subscribe } from '../locale/current.ts'
import type { BrowserEvent, NativeResult } from '../native.ts'
import { voicePost, voiceMessage, VoiceRequestError } from '../voice-client.ts'
import {
  DEVICE_PATH,
  DEVICE_TAG,
  isRecord,
  plainAudio,
  validWakeWord,
  validChat,
  type VoiceOperation,
  type VoiceTarget,
} from '../voice-contract.ts'
import type { WakeResponse } from '../audio/gate.ts'
import { WakeReply } from './wake-reply.ts'
import { focus, followFocus, taskReports, workspaceCounts } from '../reports/client.ts'
type ReportHooks = {
  unread?(count: number): void
  serial?(serial: number): void
  ready?(): boolean
  playback?(): Playback | undefined
  state?(phase: 'waiting' | 'speaking' | 'ready'): void
  message?(message: string): void
}
import type { Playback } from '../audio/playback.ts'
import type { AudioFormat, Status } from './session.ts'

export const unsupportedText = '小智官方暂不支持直接发送文字。草稿仅保留在本机，请使用语音对话。'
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
  #reports = false
  #textChat = false
  #receiptText = false
  #deviceCall = false
  #hooks?: ReportHooks
  #unread = 0
  #setUnread(count: number) {
    if (count === this.#unread) return
    this.#unread = count
    this.#hooks?.unread?.(count)
  }
  configureReports(hooks: ReportHooks) {
    this.#hooks = hooks
  }
  get reporting() {
    return this.#reports
  }
  #reportNotice = ''
  takeReportNotice() {
    const message = this.#reportNotice
    this.#reportNotice = ''
    return message
  }
  get waking() {
    return !!this.#wake
  }
  async localReport(after: number) {
    if (this.closed || !this.#reports) return
    const reply = await this.#post({ op: 'localReport', after }, 3500)
    if (
      this.closed ||
      !this.#reports ||
      !reply.ok ||
      typeof reply.serial !== 'number' ||
      !Number.isSafeInteger(reply.serial) ||
      reply.serial <= after
    )
      return
    const text = reply.text
    if (text !== undefined && (typeof text !== 'string' || !text.trim() || text.length > 256)) return
    return { serial: reply.serial, text }
  }
  // Compatibility with extensions that used to stop proactive readouts.
  cancelTaskReport() {
    return false
  }
  #watchReports(withCounts: boolean) {
    const signal = this.#controller.signal
    const stop = taskReports.subscribe((mode) => {
      if (mode === 'client' || !this.#reports) return
      this.#reports = false
      this.#setUnread(0)
      void this.#post({ op: 'reportsOff' }).catch(() => {})
    })
    signal.addEventListener('abort', stop, { once: true })
    let last = '',
      chain = Promise.resolve()
    let revision = 0
    const sync = () => {
      const value = { ...focus(), locale: current(), ...(withCounts ? { counts: workspaceCounts() } : {}) }
      if (!this.#reports || JSON.stringify(value) === last) return
      last = JSON.stringify(value)
      const version = ++revision
      // Coalesce bursts and allow one retry of read-only state. Never replay a receipt or voice frame.
      chain = chain.then(async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          if (signal.aborted || !this.#reports || version !== revision) return
          try {
            if ((await this.#post({ op: 'focus', ...value }, 3500)).ok) return
          } catch {}
        }
        if (version === revision) last = ''
      })
    }
    signal.addEventListener('abort', subscribe(sync), { once: true })
    followFocus(sync, signal)
  }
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
  async connect(target: VoiceTarget, previous?: DevicePort, inbox?: string): Promise<NativeResult> {
    if (this.#started || this.closed) return { ok: false }
    this.#started = true
    try {
      const reports = target.kind !== 'local' && !!this.#hooks && taskReports.mode() === 'client'
      // The original 0.6.0 host checked exact keys before opening a socket. Its
      // version probe is identical. Only retry that explicit local rejection,
      // never an ambiguous network failure, audio frame, or a tool operation.
      const base = { op: 'connect', target }
      let reply: Record<string, unknown>
      try {
        reply = await this.#post(
          reports
            ? {
                ...base,
                reports: true,
                locale: current(),
                ...(previous?.reporting ? { resume: previous.#key } : inbox ? { resume: inbox } : {}),
              }
            : base,
          28000,
        )
      } catch (error) {
        if (
          target.kind !== 'official' ||
          !reports ||
          this.closed ||
          !(error instanceof VoiceRequestError) ||
          error.fault !== 400
        )
          throw error
        reply = await this.#post(base, 28000)
      }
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
      this.#textChat = target.kind === 'selfHosted' && reply.textChat === true
      this.#receiptText = target.kind === 'official' && reply.receiptText === true
      this.#deviceCall = target.kind === 'selfHosted' && reply.deviceCall === true
      if (target.kind !== 'local' && reply.wakeText === true) this.#wakeFormat = status.format
      if (reports && reply.reports !== true && taskReports.mode() === 'client') {
        this.#reportNotice = '已接通。本次通话未启用任务回执，请检查小智客户端是否已更新。'
      }
      if (reports && reply.reports === true) {
        this.#reports = true
        this.#unread = -1
        this.#watchReports(reply.workspaceCounts === true)
        if (taskReports.mode() !== 'client') {
          this.#reports = false
          this.#setUnread(0)
          await this.#post({ op: 'reportsOff' })
        }
      }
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
                : 'DSH 里的设备会话已失效。请重新连接，若仍失败，请保存工作并重启 DSH。',
          )
        if (!Array.isArray(result.events) || result.events.length > 40)
          throw new VoiceRequestError(DEVICE_PATH, 'response')
        if (this.#reports) {
          const serial = result.reportSerial
          if (typeof serial === 'number' && Number.isSafeInteger(serial) && serial > 0)
            this.#hooks?.serial?.(serial)
          const count = result.unreadReports
          this.#setUnread(
            typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
              ? count
              : result.pendingReport === true
                ? 1
                : 0,
          )
        }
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
              : '小智面板处理设备消息时出错，请保存工作并重启 DSH。'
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
  get canSendText() {
    return !this.closed && this.#textChat
  }
  async notifyReceipt(serial: number) {
    // Only send the queue serial to the bridge. Never accept arbitrary official chat text here.
    const result = this.#queue.then(async () => {
      if (
        !this.#receiptText ||
        !this.#reports ||
        this.closed ||
        this.#active ||
        this.#wake ||
        taskReports.delivery(undefined, 'official') !== 'xiaozhi'
      )
        return false
      try {
        return (await this.#post({ op: 'notifyReceipt', serial }, 3500)).ok === true
      } catch {
        return false
      }
    })
    this.#queue = result.then(() => {})
    return result
  }
  get canAnnounce() {
    return this.canSendText && this.#reports && this.#deviceCall
  }
  async sendText(text: string): Promise<NativeResult> {
    if (!this.canSendText) return { ok: false, message: unsupportedText }
    if (!validChat(text) || this.#active) return { ok: false }
    this.#active = ++this.#counter
    return this.#enqueue('chat', text)
  }
  async announce(serial: number): Promise<NativeResult> {
    if (!this.canAnnounce || this.#active) return { ok: false }
    this.#active = ++this.#counter
    return this.#enqueue('announce', serial)
  }
  #enqueue(
    op: VoiceOperation | 'detect' | 'chat' | 'announce',
    data?: string | number,
  ): Promise<NativeResult> {
    const turn = this.#active
    if (!turn) return Promise.resolve({ ok: op === 'abort' })
    if (op === 'abort') this.#active = 0
    const perform = async (): Promise<NativeResult> => {
      if (this.closed || (op !== 'abort' && turn !== this.#active)) return { ok: false }
      try {
        const extra =
          op === 'chat'
            ? { text: data }
            : op === 'announce'
              ? { serial: data }
              : op === 'opus'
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
  async disconnect(reconnect = false) {
    if (this.closed) return
    this.#controller.abort()
    this.#clearWake()
    this.#active = 0
    if (this.#started)
      await voicePost(
        DEVICE_PATH,
        DEVICE_TAG,
        { op: 'disconnect', key: this.#key, ...(reconnect && this.#reports ? { reconnect: true } : {}) },
        undefined,
        4000,
        true,
      ).catch(() => {})
  }
}
