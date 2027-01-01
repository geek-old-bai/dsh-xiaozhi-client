// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { validCounts } from '../reports/workspaces.ts'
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
  validWakeWord,
  serverProfile,
  validChat,
} from '../voice-contract.ts'
import { voiceHandler } from '../voice-host.ts'
import type { ReadHistory } from '../reports/history.ts'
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
    detect?(word: string): void
    reportText?(text: string): void
    message?(text: string, announcement: boolean): void
    abort(reason?: 'wake_word_detected'): void
    finish(): void
    audio(data: Uint8Array): void
  }
}
type Factory = (identity: Identity, send: (event: DeviceEvent) => void) => Client
export function destination(target: unknown): Destination | undefined {
  if (!isRecord(target)) return
  const profile = serverProfile(target)
  if (profile?.kind === 'official') return 'official'
  if (profile?.kind === 'selfHosted') return { ota: profile.ota, selfHosted: true }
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
  wakeText = false
  destination = ''
  receiptText = false
  textChat = false
  #lastAnnouncement = 0
  closed = false
  fault?: 'expired' | 'overflow'
  connecting = true
  #pending: VoiceFrame[] = []
  #lastUnread = 0
  #lastSerial = 0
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
    if (this.#pending.length >= 320) {
      this.close('overflow')
      return
    }
    if (evt.type === 'caption' && evt.speaker === 'child') this.reports?.request(evt.text)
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
    if (
      !this.#pending.length &&
      this.#lastUnread === (this.reports?.unread ?? 0) &&
      this.#lastSerial === (this.reports?.serial ?? 0) &&
      !signal.aborted
    )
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
    this.#lastUnread = this.reports?.unread ?? 0
    this.#lastSerial = this.reports?.serial ?? 0
    return {
      ok: true,
      events: this.#pending.splice(0, 40),
      unreadReports: this.#lastUnread,
      ...(this.#lastSerial ? { reportSerial: this.#lastSerial } : {}),
    }
  }
  notifyReceipt(serial: number) {
    if (
      !this.receiptText ||
      !this.reports ||
      serial <= this.#lastAnnouncement ||
      this.#audioDeadline ||
      this.closed ||
      this.connecting
    )
      return false
    const item = this.reports.localReport(serial - 1)
    if (!item.text || item.serial !== serial || !this.client.turn.reportText) return false
    this.#lastAnnouncement = serial
    this.client.turn.reportText(item.text)
    return true
  }
  apply(op: string, turn: number, payload: unknown) {
    if (this.closed || this.connecting) return false
    if ((op === 'chat' || op === 'announce') && turn > this.activeTurn) {
      const device = this.client.turn
      if (!this.textChat || !device.message || this.#audioDeadline) return false
      const announce = op === 'announce'
      let text: string
      if (announce) {
        if (
          !this.reports ||
          typeof payload !== 'number' ||
          !Number.isSafeInteger(payload) ||
          payload <= this.#lastAnnouncement
        )
          return false
        const item = this.reports.localReport(payload - 1)
        if (!item.text || item.serial !== payload) return false
        this.#lastAnnouncement = payload
        text = item.text
      } else {
        if (!validChat(payload)) return false
        text = payload
      }
      this.#pending = this.#pending.filter((p) => !p.turn)
      this.activeTurn = turn
      this.reports?.request(announce ? '' : text)
      device.message(text, announce)
      return true
    }
    if (op === 'detect' && turn > this.activeTurn) {
      const device = this.client.turn
      if (!this.wakeText || !device.detect || !validWakeWord(payload) || this.#audioDeadline) return false
      this.#pending = this.#pending.filter((p) => !p.turn)
      this.activeTurn = turn
      device.detect(payload)
      return true
    }
    if (op === 'listen' && turn > this.activeTurn) {
      this.reports?.request()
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
  extension?: { registry: McpRegistry; subscribe: EventSource; history?: ReadHistory },
) {
  let link: VoiceLink | undefined
  // Only the same live panel can resume its read-only inbox during a socket replacement.
  let held:
    | {
        key: string
        destination: string
        reports: TaskReports
        timer: ReturnType<typeof setTimeout>
        standby?: boolean
        wake?: () => void
      }
    | undefined
  function releaseHeld(resume?: unknown, destination?: string) {
    if (!held) return
    const prior = held
    held = undefined
    prior.wake?.()
    clearTimeout(prior.timer)
    if (resume === prior.key && destination === prior.destination) return prior.reports
    prior.reports.close()
    return undefined
  }
  lifetime.addEventListener(
    'abort',
    () => {
      releaseHeld()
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
      if (op === 'standbyOff' && exact()) {
        if (held?.standby && held.key === key) releaseHeld()
        return { ok: true }
      }
      // Local long poll. No OTA, device lease, microphone or report content in this response.
      if (op === 'standby' && exact('target', 'locale')) {
        const target = destination(msg.target)
        if (
          !extension ||
          !target ||
          (target !== 'official' && !target.selfHosted) ||
          (link && !link.closed) ||
          signal.aborted
        )
          return { ok: false }
        const address = JSON.stringify(target)
        if (!held) {
          try {
            const reports = new TaskReports(
              extension.registry,
              extension.subscribe,
              () => {
                if (held?.key === key) held.wake?.()
              },
              language(msg.locale),
              extension.history,
            )
            held = {
              key,
              destination: address,
              reports,
              standby: true,
              timer: setTimeout(() => releaseHeld(), 60000).unref(),
            }
          } catch {
            return { ok: false }
          }
        }
        const inbox = held
        if (!inbox.standby || inbox.key !== key || inbox.destination !== address || inbox.wake)
          return { ok: false }
        inbox.timer.refresh()
        if (!inbox.reports.unread)
          await new Promise<void>((resolve) => {
            const wake = () => {
              clearTimeout(timer)
              signal.removeEventListener('abort', wake)
              inbox.wake = undefined
              resolve()
            }
            const timer = setTimeout(wake, 12000)
            inbox.wake = wake
            signal.addEventListener('abort', wake, { once: true })
          })
        if (signal.aborted || held !== inbox) return { ok: false }
        inbox.timer.refresh()
        return { ok: true, pending: inbox.reports.unread > 0 }
      }
      if (op === 'connect') {
        const target = destination(msg.target)
        if (
          !exact('target', 'reports', 'locale', 'resume') ||
          (msg.resume !== undefined && (typeof msg.resume !== 'string' || msg.reports !== true)) ||
          (msg.reports !== undefined && msg.reports !== true)
        )
          return
        if (!target && isRecord(msg.target) && msg.target.kind === 'local')
          return { ok: false, message: '仅支持本机回环地址，例如 http://127.0.0.1:8003/xiaozhi/ota/' }
        if (!target) return
        if (link && !link.closed) return { ok: false, message: '另一个设备正在通话，请先断开。' }
        let current: VoiceLink
        try {
          current = link = new VoiceLink(key, identityFor(target), factory)
          current.destination = JSON.stringify(target)
          const allowReports = (target === 'official' || target.selfHosted) && msg.reports && extension
          const resumed = releaseHeld(allowReports ? msg.resume : undefined, current.destination)
          if (resumed) {
            current.reports = resumed
            resumed.onChange(current.notify)
          } else if (allowReports && extension) {
            try {
              current.reports = new TaskReports(
                extension.registry,
                extension.subscribe,
                current.notify,
                language(msg.locale),
                extension.history,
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
          current.receiptText =
            target === 'official' && !!current.reports && typeof current.client.turn.reportText === 'function'
          current.textChat =
            target !== 'official' && !!target.selfHosted && typeof current.client.turn.message === 'function'
          current.wakeText =
            (target === 'official' || !!target.selfHosted) && typeof current.client.turn.detect === 'function'
          current.connecting = false
          current.touch()
          return {
            ok: true,
            status,
            ...(current.receiptText ? { receiptText: true } : {}),
            ...(current.textChat ? { textChat: true, deviceCall: !!current.reports } : {}),
            ...(current.reports ? { reports: true, workspaceCounts: true } : {}),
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
      if (op === 'disconnect' && (exact() || (exact('reconnect') && msg.reconnect === true))) {
        if (msg.reconnect && link.reports) {
          const reports = link.reports
          link.reports = undefined
          reports.onChange(() => {})
          held = {
            key,
            destination: link.destination,
            reports,
            timer: setTimeout(() => releaseHeld(), 5000).unref(),
          }
        }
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
        exact('session', 'running', 'locale', 'counts') &&
        (msg.counts === undefined || validCounts(msg.counts)) &&
        link.reports &&
        typeof msg.session === 'string' &&
        msg.session.length <= 256 &&
        typeof msg.running === 'boolean'
      ) {
        link.reports.focus(msg.session, msg.running, msg.locale, msg.counts)
        return { ok: true }
      }
      if (
        op === 'localReport' &&
        exact('after') &&
        link.reports &&
        typeof msg.after === 'number' &&
        Number.isSafeInteger(msg.after) &&
        msg.after >= 0
      ) {
        return { ok: true, ...link.reports.localReport(msg.after) }
      }
      if (op === 'reportsOff' && exact()) {
        link.reports?.close()
        link.reports = undefined
        return { ok: true }
      }
      if (op === 'notifyReceipt') {
        if (
          !exact('serial') ||
          !link.receiptText ||
          !link.reports ||
          typeof msg.serial !== 'number' ||
          !Number.isSafeInteger(msg.serial) ||
          msg.serial < 1
        )
          return
        try {
          return { ok: link.notifyReceipt(msg.serial) }
        } catch {
          return { ok: false }
        }
      }
      if (op === 'chat' || op === 'announce') {
        if (
          !link.textChat ||
          !Number.isSafeInteger(turn) ||
          typeof turn !== 'number' ||
          turn < 1 ||
          !(op === 'chat'
            ? exact('turn', 'text') && validChat(msg.text)
            : link.reports && exact('turn', 'serial') && Number.isSafeInteger(msg.serial))
        )
          return
        try {
          const ok = link.apply(op, turn, op === 'chat' ? msg.text : msg.serial)
          if (ok) link.touch()
          return { ok }
        } catch {
          return { ok: false }
        }
      }
      if (
        !['listen', 'finish', 'abort', 'opus', 'detect'].includes(op) ||
        typeof turn !== 'number' ||
        !Number.isSafeInteger(turn) ||
        turn < 1 ||
        !(op === 'opus'
          ? exact('turn', 'data')
          : op === 'detect'
            ? exact('turn', 'word') && validWakeWord(msg.word)
            : op === 'abort'
              ? exact('turn', 'reason') && (msg.reason === undefined || msg.reason === 'wake_word_detected')
              : exact('turn'))
      )
        return
      try {
        const ok = link.apply(op, turn, op === 'detect' ? msg.word : op === 'abort' ? msg.reason : msg.data)
        if (ok) link.touch()
        return { ok }
      } catch {
        return { ok: false }
      }
    },
    lifetime,
  )
}
