// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { language } from '../locale/report.ts'
import { storage } from '../storage.ts'
import { XiaozhiClient } from './socket.ts'
import { DeviceError, loadIdentity, localAddress, type Identity, type Target } from './bootstrap.ts'
import type { DeviceEvent, Status } from './session.ts'
import type { BrowserEvent } from '../native.ts'
import { officialIdentity } from '../official.ts'
import {
  DEVICE_TAG,
  isRecord,
  maxDeviceBody,
  plainAudio,
  validDeviceText,
  validWakeWord,
} from '../voice-contract.ts'
import { voiceHandler } from '../voice-host.ts'
import { TaskReports, type EventSource } from '../reports/host.ts'
import type { McpRegistry } from '../mcp/registry.ts'

const localDir = storage('loopback')

type Destination = Target | 'official'
type VoiceFrame = { turn: number; event: BrowserEvent }
type Client = {
  connect(target: Destination): Promise<Status>
  disconnect(): void
  readonly status: Status
  readonly turn: {
    start(): void
    text?(text: string): void
    detect?(word: string): void
    abort(reason?: 'wake_word_detected'): void
    finish(): void
    audio(data: Uint8Array): void
  }
}
type Factory = (identity: Identity, send: (event: DeviceEvent) => void) => Client
export function destination(target: unknown): Destination | undefined {
  if (!isRecord(target)) return
  if (target.kind === 'official' && Object.keys(target).length === 1) return 'official'
  if (
    target.kind !== 'local' ||
    typeof target.ota !== 'string' ||
    Object.keys(target).some((k) => !['kind', 'ota', 'wsPort'].includes(k))
  )
    return
  const value = target.wsPort
  if (
    value !== undefined &&
    (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535)
  )
    return
  try {
    const ota = localAddress(target.ota, 'ota').url
    return { ota, ...(value ? { wsPort: value } : {}) }
  } catch {
    return
  }
}

class VoiceLink {
  reports?: TaskReports
  notify = () => this.#wake?.()
  readonly client: Client
  readonly key: string
  activeTurn = 0
  directText = false
  wakeText = false
  closed = false
  fault?: 'expired' | 'overflow'
  connecting = true
  #pending: VoiceFrame[] = []
  #wake?: () => void
  #idle?: ReturnType<typeof setTimeout>
  #sent = 0
  #audioDeadline = 0
  constructor(key: string, identity: Identity, factory: Factory) {
    this.key = key
    this.client = factory(identity, (event) => this.push(event))
    this.touch()
  }
  touch() {
    clearTimeout(this.#idle)
    if (!this.closed) this.#idle = setTimeout(() => this.close('expired'), 35000).unref()
  }
  close(fault?: 'expired' | 'overflow') {
    if (this.closed) return
    this.fault = fault
    this.closed = true
    this.reports?.close()
    this.reports = undefined
    clearTimeout(this.#idle)
    this.client.disconnect()
    this.#pending = []
    this.#wake?.()
  }
  push(evt: DeviceEvent) {
    if (this.closed || (this.connecting && evt.type !== 'catalog')) return
    if (this.reports?.reading && !this.reports.consumed && evt.type === 'audio') return
    if (this.#pending.length >= 320) {
      this.close('overflow')
      return
    }
    if (evt.type === 'state' && evt.phase !== 'ready') this.#audioDeadline = 0
    const event: BrowserEvent =
      evt.type === 'audio' ? { type: 'audio', data: Buffer.from(evt.bytes).toString('base64') } : evt
    this.#pending.push({
      turn: evt.type === 'state' || evt.type === 'ended' || evt.type === 'catalog' ? 0 : this.activeTurn,
      event,
    })
    this.#wake?.()
  }
  async next(signal: AbortSignal) {
    if (this.#wake || this.closed || this.connecting) return { ok: false }
    if (!this.#pending.length && !signal.aborted)
      await new Promise<void>((resolve) => {
        const wake = () => {
          clearTimeout(timer)
          this.#wake = undefined
          signal.removeEventListener('abort', wake)
          resolve()
        }
        const timer = setTimeout(wake, 6000)
        this.#wake = wake
        signal.addEventListener('abort', wake, { once: true })
      })
    if (this.closed || signal.aborted) return { ok: false, fault: this.fault }
    return {
      ok: true,
      events: this.#pending.splice(0, 40),
      ...(this.reports
        ? {
            pendingReport: this.reports.pending,
            reportRead: this.reports.consumed,
            reportTurn: this.activeTurn,
          }
        : {}),
    }
  }
  apply(op: string, turn: number, payload: unknown) {
    if (this.closed || this.connecting) return false
    if (op === 'text' || op === 'reportText') {
      const device = this.client.turn
      if (
        !this.directText ||
        !device.text ||
        turn <= this.activeTurn ||
        this.#audioDeadline ||
        this.reports?.reading
      )
        return false
      const text = op === 'reportText' ? this.reports?.prompt : payload
      if (!validDeviceText(text)) return false
      if (op === 'reportText' && !this.reports?.begin('text')) return false
      this.#pending = this.#pending.filter((p) => !p.turn)
      this.activeTurn = turn
      try {
        device.text(text)
        return true
      } catch (error) {
        this.reports?.end(true)
        throw error
      }
    }
    if (op === 'detect' && turn > this.activeTurn) {
      const device = this.client.turn
      if (!this.wakeText || !device.detect || !validWakeWord(payload) || this.#audioDeadline) return false
      this.#pending = this.#pending.filter((p) => !p.turn)
      this.activeTurn = turn
      device.detect(payload)
      return true
    }
    if ((op === 'listen' || op === 'report') && turn > this.activeTurn) {
      if (op === 'report' && !this.reports?.begin()) return false
      if (op === 'listen') this.reports?.end()
      this.client.turn.start()
      this.#pending = this.#pending.filter((p) => !p.turn)
      this.activeTurn = turn
      this.#sent = 0
      this.#audioDeadline = Date.now() + 18000
      return true
    }
    if (turn !== this.activeTurn || turn < 1) return false
    if (op === 'abort') {
      if (payload !== undefined && (!this.wakeText || payload !== 'wake_word_detected')) return false
      this.#audioDeadline = 0
      this.client.turn.abort(payload)
      this.reports?.end()
      this.#pending = this.#pending.filter((p) => !p.turn)
      return true
    }
    if (Date.now() > this.#audioDeadline) return false
    if (op === 'finish') {
      this.#audioDeadline = 0
      this.client.turn.finish()
      return true
    }
    if (op === 'opus' && plainAudio(payload, 5464) && this.#sent < 255) {
      const bytes = Buffer.from(payload, 'base64')
      if (!bytes.length || bytes.length > 4096) return false
      this.client.turn.audio(bytes)
      this.#sent++
      return true
    }
    return false
  }
}

/** One outgoing connection per plugin instance. A random, per-panel handle never leaves DSH.
 * Events are bounded and consumed by one authenticated POST at a time. No custom listener. */
export function createDeviceHandler(
  lifetime: AbortSignal,
  factory: Factory = (identity, send) => new XiaozhiClient(identity, send),
  identityFor = (target: Destination) =>
    target === 'official' ? officialIdentity() : loadIdentity(localDir),
  extension?: { registry: McpRegistry; subscribe: EventSource },
) {
  let link: VoiceLink | undefined
  lifetime.addEventListener(
    'abort',
    () => {
      link?.close()
      link = undefined
    },
    { once: true },
  )
  return voiceHandler(
    DEVICE_TAG,
    maxDeviceBody,
    async (msg, signal) => {
      const { op, key, turn } = msg
      if (
        lifetime.aborted ||
        typeof key !== 'string' ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key) ||
        typeof op !== 'string'
      )
        return
      const exact = (...keys: string[]) =>
        Object.keys(msg).every((k) => k === 'op' || k === 'key' || keys.includes(k))
      if (op === 'connect') {
        const target = destination(msg.target)
        if (!exact('target', 'reports', 'locale') || (msg.reports !== undefined && msg.reports !== true))
          return
        if (!target && isRecord(msg.target) && msg.target.kind === 'local')
          return { ok: false, message: '仅支持本机回环地址，例如 http://127.0.0.1:8003/xiaozhi/ota/' }
        if (!target) return
        if (link && !link.closed) return { ok: false, message: '另一个设备正在通话，请先断开。' }
        let current: VoiceLink
        try {
          current = link = new VoiceLink(key, identityFor(target), factory)
          if (target === 'official' && msg.reports && extension) {
            try {
              current.reports = new TaskReports(
                extension.registry,
                extension.subscribe,
                current.notify,
                language(msg.locale),
              )
            } catch {
              /* A conflicting external tool must not prevent a call. */
            }
          }
        } catch {
          return { ok: false, message: '无法读取模拟设备配置。' }
        }
        const cancel = () => current.close()
        signal.addEventListener('abort', cancel, { once: true })
        try {
          const status = await current.client.connect(target)
          if (signal.aborted || current.closed || lifetime.aborted) {
            current.close()
            return { ok: false }
          }
          current.directText = target === 'official' && typeof current.client.turn.text === 'function'
          current.wakeText = target === 'official' && typeof current.client.turn.detect === 'function'
          current.connecting = false
          current.touch()
          return {
            ok: true,
            status,
            ...(current.reports ? { reports: true } : {}),
            ...(current.directText ? { directText: true } : {}),
            ...(current.wakeText ? { wakeText: true } : {}),
          }
        } catch (e) {
          current.close()
          return {
            ok: false,
            message: e instanceof DeviceError ? e.message : '连接小智失败，请检查网络。',
            ...(e instanceof DeviceError && e.code === 'ACTIVATION' ? { activationRequired: true } : {}),
          }
        } finally {
          signal.removeEventListener('abort', cancel)
        }
      }
      if (!link || key !== link.key) return { ok: false }
      if (link.closed) return { ok: false, ...(op === 'next' ? { fault: link.fault } : {}) }
      if (op === 'disconnect' && exact()) {
        link.close()
        link = undefined
        return { ok: true }
      }
      if (op === 'next' && exact()) {
        link.touch()
        return link.next(signal)
      }
      if (
        op === 'focus' &&
        exact('session', 'running', 'locale') &&
        link.reports &&
        typeof msg.session === 'string' &&
        msg.session.length <= 256 &&
        typeof msg.running === 'boolean'
      ) {
        link.reports.focus(msg.session, msg.running, msg.locale)
        return { ok: true }
      }
      if (op === 'skipReport' && exact() && link.reports?.begin()) {
        link.reports.end(true)
        link.notify()
        return { ok: true }
      }
      if (op === 'reportsOff' && exact()) {
        if (link.reports?.reading) link.apply('abort', link.activeTurn, undefined)
        link.reports?.close()
        link.reports = undefined
        return { ok: true }
      }
      if (op === 'reportEnd' && exact('turn') && turn === link.activeTurn && link.reports?.reading) {
        link.client.turn.abort()
        link.reports.end(true)
        link.notify()
        return { ok: true }
      }
      if (
        !['listen', 'report', 'finish', 'abort', 'opus', 'detect', 'text', 'reportText'].includes(op) ||
        typeof turn !== 'number' ||
        !Number.isSafeInteger(turn) ||
        turn < 1 ||
        !(op === 'opus'
          ? exact('turn', 'data')
          : op === 'text'
            ? exact('turn', 'text') && validDeviceText(msg.text)
            : op === 'detect'
              ? exact('turn', 'word') && validWakeWord(msg.word)
              : op === 'abort'
                ? exact('turn', 'reason') &&
                  (msg.reason === undefined || msg.reason === 'wake_word_detected')
                : exact('turn'))
      )
        return
      try {
        const ok = link.apply(
          op,
          turn,
          op === 'text' ? msg.text : op === 'detect' ? msg.word : op === 'abort' ? msg.reason : msg.data,
        )
        if (ok) link.touch()
        return { ok }
      } catch {
        return { ok: false }
      }
    },
    lifetime,
  )
}
