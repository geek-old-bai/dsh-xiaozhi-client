// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { ServerProfile } from '../../types/ui.d.ts'
import { validChat } from '../voice-contract.ts'
import { recordCall, type CallReason } from '../call-history.ts'
import { callPreferences, watchCallPreferences } from '../call-preferences.ts'
import type { CallWindow, ComputerActivity } from '../call-window.ts'
import { LocalReadout } from '../reports/readout.ts'
import { followFocus, running } from '../reports/client.ts'
import { DevicePort, unsupportedText } from './port.ts'
import { Downlink, Uplink } from '../audio/codec.ts'
import type { VoiceGate, VoiceSessionHooks } from '../audio/gate.ts'
import type { AudioFormat } from './session.ts'
import type { BrowserEvent } from '../native.ts'
import { AudioSetupError } from '../audio/settings.ts'

export type CallPhase = 'connecting' | 'permission' | 'ready' | 'hearing' | 'waiting' | 'speaking'
export type CallEvents = {
  taskChanged?(active: boolean): void
  localReading?(active: boolean): void
  unreadReports?(count: number): void
  reportNotice?(text: string): void
  live(): boolean
  interrupted?(): void
  recovered?(): void
  state(phase: CallPhase): void
  begin(): void
  caption(speaker: 'child' | 'device', text: string): void
  retry?: VoiceSessionHooks['retry']
  ended(message: string, activation: boolean, reason?: CallReason): void
}
type Input = (signal: AbortSignal, hooks: VoiceSessionHooks) => Promise<VoiceGate>
/** Official voice conversation. MCP handlers run in the host. */
export class OfficialCall {
  #events: CallEvents
  #open: Input
  #port: DevicePort
  #gate?: VoiceGate
  #capture = new AbortController()
  #encoder?: Uplink
  #player?: Downlink
  #phase: CallPhase = 'connecting'
  #format?: AudioFormat
  #epoch = 0
  #timeout?: ReturnType<typeof setTimeout>
  #finishAck?: Promise<unknown>
  #interrupted = false
  #connected = false
  disconnected: Promise<void> = Promise.resolve()
  #recovering = false
  #lastRecovery = -Infinity
  #task = false
  #explicitTask = false
  #idleUntil = 0
  #idleSeconds = 240
  get reconnecting() {
    return this.#recovering
  }
  /** Extension-owned work and DSH sessions can overlap. Either keeps this call alive. */
  taskRunning(active: boolean) {
    this.#explicitTask = active
    this.#syncTasks()
  }
  #syncTasks() {
    const active = this.#explicitTask || running()
    if (this.closed || active === this.#task) return
    this.#task = active
    this.#events.taskChanged?.(active)
    this.#idleUntil = 0
    if (this.#phase === 'ready') this.#idle()
  }
  #idle() {
    clearTimeout(this.#timeout)
    if (this.#task || this.closed || !this.#idleSeconds) return
    this.#idleUntil ||= Date.now() + this.#idleSeconds * 1000
    this.#timeout = setTimeout(
      () => {
        if (!this.closed && this.#phase === 'ready' && !this.#task)
          this.close('一段时间没有说话，已挂断小智。', false, 'idle')
      },
      Math.max(0, this.#idleUntil - Date.now()),
    )
  }
  #reports: LocalReadout
  #localReading = false
  #readingId = 0
  get playback() {
    return this.#gate?.playback
  }
  get canTalkOverReading() {
    return (
      this.playback?.context.state === 'running' &&
      this.#gate?.state !== 'armed' &&
      this.#gate?.state !== 'checking'
    )
  }
  #surface?: CallWindow
  get retainsWindow() {
    return !!this.#surface?.retained
  }
  get verifiedWindow() {
    return !!this.#surface?.verified
  }
  computer(event: ComputerActivity) {
    if (!this.closed && this.#gate) this.#surface?.computer(event)
  }
  #profile: ServerProfile
  #announcement = 0
  #typedTurn = false
  #audioGuard?: ReturnType<typeof setTimeout>
  constructor(
    open: Input,
    events: CallEvents,
    surface?: CallWindow,
    profile: ServerProfile = { kind: 'official' },
  ) {
    this.#profile = { ...profile }
    this.#surface = surface
    this.#events = events
    this.#open = open
    this.#reports = new LocalReadout(this.signal, {
      server: this.#profile.kind,
      ready: () => {
        const gate = this.#gate
        if (
          !this.#valid() ||
          this.#recovering ||
          this.#phase !== 'ready' ||
          this.#localReading ||
          this.#port.waking ||
          !this.#port.reporting ||
          !gate ||
          gate.speaking ||
          gate.state === 'checking' ||
          gate.playback?.context.state !== 'running'
        )
          return
        return gate.playback
      },
      announce: (serial) => {
        if (this.#profile.kind === 'official') {
          const port = this.#port
          const token = this.#epoch
          void port.notifyReceipt(serial).then((written) => {
            if (this.#valid(token) && port === this.#port && port.reporting)
              this.#events.reportNotice?.(
                written ? '官方未确认文字回执，可向小智查询。' : '文字回执未送达，可向小智查询。',
              )
          })
          return true
        }
        if (!this.#port.canAnnounce) return false
        this.#announcement = serial
        this.#state('waiting')
        const token = this.#epoch
        this.#audioGuard = setTimeout(() => this.#fallback(token), 8000)
        void this.#port.announce(serial).then((reply) => {
          if (!reply.ok) this.#fallback(token)
        })
        return true
      },
      get: (after) => this.#port.localReport(after),
      reading: (active) => {
        if (!this.#valid()) return
        this.#gate?.setEngaged(active)
        this.#events.localReading?.(active)
      },
      notice: (text) => this.#events.reportNotice?.(text),
    })
    this.#port = this.#newPort()
  }
  #newPort() {
    const port = new DevicePort((event) => {
      if (this.#port === port) this.#receive(event)
    })
    port.configureReports({
      serial: (value) => {
        if (this.#port === port && !this.#textOnly && this.#valid()) this.#reports.pending(value)
      },
      unread: (count) => {
        if (this.#port === port && this.#valid()) this.#events.unreadReports?.(count)
      },
      message: (text) => {
        if (this.#port === port && this.#valid()) this.#events.reportNotice?.(text)
      },
    })
    return port
  }
  get signal() {
    return this.#capture.signal
  }
  get closed() {
    return this.#capture.signal.aborted
  }
  #valid(epoch = this.#epoch) {
    return !this.closed && epoch === this.#epoch && this.#events.live()
  }
  #state(phase: CallPhase, resume = false) {
    if (this.closed) return
    clearTimeout(this.#timeout)
    if (phase !== 'ready') this.#reports.cancel()
    this.#phase = phase
    this.#gate?.setEngaged(this.#localReading || phase === 'waiting' || phase === 'speaking')
    this.#events.state(phase)
    if (phase === 'ready') {
      this.#reports.schedule()
      const notice = this.#port.takeReportNotice()
      if (notice) this.#events.reportNotice?.(notice)
      if (!resume) this.#idleUntil = 0
      this.#idle()
      return
    }
    const seconds = { connecting: 31, permission: 32, hearing: 19, waiting: 28, speaking: 70 }[phase]
    const token = this.#epoch
    this.#timeout = setTimeout(() => {
      if (this.closed || this.#epoch !== token || this.#phase !== phase) return
      if (
        (phase === 'waiting' || phase === 'speaking') &&
        this.#valid() &&
        !this.#port.closed &&
        (this.#gate || this.#textOnly)
      ) {
        // No task cancellation and no replay of audio, transcripts or tool results.
        // A healthy socket can accept another listen after this turn's abort.
        recordCall('timeout')
        const typed = this.#typedTurn
        this.#interrupt(false, true)
        if (typed) this.#events.reportNotice?.('自建服务未回复，未自动重发。')
        if (!this.closed) this.#events.recovered?.()
        return
      }
      this.close(
        phase === 'permission' ? '未能取得麦克风，请检查录音权限。' : '小智通话超时，请重试。',
        false,
        this.#recovering ? 'reconnectFailed' : 'expired',
      )
    }, seconds * 1000)
  }
  #fallback(token: number) {
    if (!this.#valid(token) || !this.#announcement || this.#player?.audible) return
    this.#interrupt(false, false)
    this.#events.reportNotice?.('小智未确认播报，可查询未读回执。')
  }
  #reset() {
    clearTimeout(this.#audioGuard)
    this.#announcement = 0
    this.#typedTurn = false
    this.#epoch++
    this.#finishAck = undefined
    this.#encoder?.close()
    this.#encoder = undefined
    this.#player?.close()
    this.#player = undefined
  }
  /** Local readout uses the same echo reference as device Opus. A release
   * after an interruption must never clear the new utterance's pre-roll. */
  holdForReading() {
    if (!this.#valid() || this.#phase !== 'ready' || !this.#gate || this.#localReading) return
    this.#reports.cancel()
    this.#port.cancelWake()
    this.#localReading = true
    const id = ++this.#readingId
    this.#gate.setEngaged(true)
    if (!this.canTalkOverReading) this.#gate.reset(false)
    let released = false
    return async () => {
      if (released) return
      released = true
      if (!this.canTalkOverReading) await new Promise<void>((done) => setTimeout(done, 280))
      if (this.#readingId !== id) return
      if (!this.canTalkOverReading) this.#gate?.reset(false)
      this.#localReading = false
      this.#gate?.setEngaged(false)
      this.#reports.schedule()
    }
  }
  wakeNow() {
    return this.#valid() && this.#phase === 'ready' && !!this.#gate?.wakeNow()
  }
  interrupt(woken = false) {
    if (this.#reports.playing) {
      this.#reports.cancel()
      this.#reports.schedule()
      return
    }
    this.#interrupt(woken, false)
  }
  #interrupt(woken: boolean, rearm: boolean) {
    if (!rearm && this.#port.cancelWake()) return
    if (!this.#valid() || !['hearing', 'waiting', 'speaking'].includes(this.#phase)) return
    this.#events.interrupted?.()
    this.#reset()
    this.#gate?.reset(rearm)
    this.#interrupted = true
    const sent = this.#port.send('abort', woken === true ? 'wake_word_detected' : undefined)
    const token = this.#epoch
    if (rearm)
      void sent.then((result) => {
        if (!result.ok && this.#valid(token)) this.#error(token)
      })
    this.#state('ready')
  }
  close(message = '', activation = false, reason: CallReason = message ? 'setup' : 'session') {
    if (this.closed) return
    recordCall(reason)
    clearTimeout(this.#timeout)
    this.#capture.abort()
    this.#gate = undefined
    this.#reset()
    this.disconnected = this.#port.disconnect()
    this.#events.ended(message, activation, reason)
  }
  #error(token: number) {
    if (!this.closed && token === this.#epoch)
      this.close('小智通话中断，请检查网络后再拨。', false, 'transport')
  }
  #textOnly = false
  async sendText(text: string) {
    if (!this.#valid()) return false
    if (this.#profile.kind !== 'selfHosted' || !this.#port.canSendText) {
      this.#events.reportNotice?.(
        this.#profile.kind === 'official' ? unsupportedText : '自建服务未启用文字对话。',
      )
      return false
    }
    if (
      !validChat(text) ||
      this.#phase !== 'ready' ||
      this.#recovering ||
      this.#port.waking ||
      this.#localReading ||
      this.#gate?.speaking ||
      this.#gate?.state === 'checking'
    )
      return false
    this.#reset()
    const token = this.#epoch
    this.#typedTurn = true
    this.#events.begin()
    this.#events.caption('child', text.trim())
    this.#state('waiting')
    const result = await this.#port.sendText(text.trim())
    if (!result.ok && this.#valid(token)) {
      this.#interrupt(false, false)
      this.#events.reportNotice?.('文字发送失败，已保留草稿。')
    }
    return result.ok
  }
  async sendPcm(pcm: Int16Array) {
    if (
      !this.#textOnly ||
      !this.#valid() ||
      this.#phase !== 'ready' ||
      !pcm.length ||
      pcm.length % 320 ||
      pcm.length > 16000 * 15 ||
      document.hidden
    )
      return false
    this.#begin()
    const token = this.#epoch
    if (!this.#encoder) return false
    for (let i = 0; i < pcm.length; i += 320) this.#encoder.write(pcm.subarray(i, i + 320))
    await this.#finish()
    return this.#valid(token)
  }
  async start(mode: 'voice' | 'text' = 'voice', inbox?: string) {
    if (this.#connected || !this.#valid()) return
    this.#textOnly = mode === 'text'
    this.#connected = true
    this.#idleSeconds = callPreferences().idleSeconds
    watchCallPreferences(this.signal, () => {
      const next = callPreferences().idleSeconds
      if (next === this.#idleSeconds) return
      this.#idleSeconds = next
      this.#idleUntil = 0
      if (this.#phase === 'ready') this.#idle()
    })
    // Local activity is independent of MCP consent, transport and reconnects.
    followFocus(() => this.#syncTasks(), this.signal)
    this.#surface?.warm()
    this.#state('connecting')
    try {
      if (!window.AudioDecoder || (!this.#textOnly && (!window.AudioEncoder || !window.AudioWorkletNode))) {
        return this.close('当前 DSH 缺少 Opus 音频支持。请升级桌面端。')
      }
      const res = await this.#port.connect(this.#profile, undefined, inbox)
      if (!this.#valid()) return this.close()
      if (!res.ok || !this.#format) {
        return this.close(
          res.activationRequired ? '小智设备需要激活。' : res.message || '无法连接小智官方服务。',
          !!res.activationRequired,
        )
      }
      if (this.#textOnly) return this.#state('ready')
      this.#state('permission')
      const gate = await this.#open(this.#capture.signal, {
        blocked: () => this.#recovering || !this.#valid(),
        busy: () => this.#localReading && !this.canTalkOverReading,
        preserveBargeIn: true,
        lost: (message, reason) =>
          this.close(message ?? '麦克风不可用，已结束通话。', false, reason ?? 'audio'),
        checkWindow: () => {
          if (this.#phase === 'hearing') this.interrupt()
        },
        wake: (state, detected) => {
          if (state === 'open' || state === 'checking') this.#reports.cancel()
          if (state === 'armed') this.#reports.schedule()
          if (state === 'open') {
            if (this.#phase === 'speaking' || this.#phase === 'waiting') this.interrupt(detected)
            else if (this.#phase === 'ready') this.#state('ready')
          } else this.#port.cancelWake()
        },
        detect: (word, progress) =>
          this.#valid() &&
          this.#phase === 'ready' &&
          this.#port.detect(word, this.#gate?.playback, progress, () => this.#valid() && !this.#localReading),
        retry: (hint) => {
          if (
            !this.#valid() ||
            this.#phase !== 'ready' ||
            this.#localReading ||
            !this.#gate ||
            this.#gate.state === 'armed' ||
            this.#gate.state === 'checking'
          )
            return
          this.#events.retry?.(hint)
        },
        start: () => this.#begin(),
        maxFrames: 735,
        endFrames: 34,
        stream: (pcm) => this.#encoder?.write(pcm),
        utterance: (pcm) => {
          pcm.fill(0)
          void this.#finish()
        },
        noise: () => this.interrupt(),
      })
      if (!this.#valid()) return this.close()
      this.#gate = gate
      this.#state('ready')
      if (this.#valid()) gate.connected?.()
    } catch (error) {
      if (!this.closed)
        this.close(
          error instanceof AudioSetupError
            ? error.message
            : this.#phase === 'permission'
              ? '没有取得麦克风，请检查 DSH 录音权限。'
              : '连接失败，请在侧栏小智客户端检查设备和网络。',
        )
    }
  }
  #begin() {
    if (this.#recovering || !this.#valid() || !this.#format) return
    this.#reports.cancel()
    if (this.#localReading) {
      if (!this.canTalkOverReading) return
      this.#readingId++
      this.#localReading = false
      this.#events.interrupted?.()
    }
    // Closing the old playback is local and synchronous. DevicePort serialises
    // the old server abort before the next listen, never a DSH cancellation.
    this.#interrupted ||= this.#phase === 'waiting' || this.#phase === 'speaking'
    this.#reset()
    const token = this.#epoch
    this.#events.begin()
    this.#state('hearing')
    const listening = this.#port.send('listen')
    void listening.then((result) => {
      if (!result.ok) this.#error(token)
    })
    try {
      this.#encoder = new Uplink(
        async (data) => {
          if (!(await listening).ok || !this.#valid(token)) return
          if (!(await this.#port.send('opus', data)).ok) throw Error()
        },
        () => this.#error(token),
      )
    } catch {
      this.#error(token)
    }
  }
  async #finish() {
    if (!this.#encoder || this.#phase !== 'hearing') return
    const token = this.#epoch
    try {
      await this.#encoder.finish()
      if (!this.#valid(token)) return
      this.#encoder = undefined
      this.#state('waiting')
      this.#finishAck = this.#port.send('finish').then((result) => {
        if (!this.#valid(token)) return
        if (!result.ok) return this.#error(token)
      })
      await this.#finishAck
    } catch {
      this.#error(token)
    }
  }
  async #drain(token: number) {
    try {
      await this.#finishAck
      if (!this.#valid(token)) return
      await this.#player?.drain()
      if (!this.#valid(token)) return
      const silent = this.#announcement && !this.#player?.audible ? this.#announcement : 0
      this.#port.drained()
      this.#interrupted = false
      this.#reset()
      this.#state('ready')
      if (silent) this.#events.reportNotice?.('小智未确认播报，可查询未读回执。')
    } catch {
      this.#error(token)
    }
  }
  /** Replace only the transport. Retain the original capture lifetime and
   * DSH binding. Never retry an utterance, a tool reply or a readout. */
  async #recover(reason: 'socket' | 'bridge') {
    const previous = this.#port
    this.#lastRecovery = performance.now()
    this.#recovering = true
    recordCall(reason)
    if (this.#phase !== 'ready') this.#events.interrupted?.()
    this.#reset()
    this.#interrupted = false
    this.#format = undefined
    this.#state('connecting')
    this.#gate?.reset()
    const token = this.#epoch
    try {
      await previous.disconnect(true)
      // Let the old host release its exclusive device lease.
      await new Promise<void>((done) => setTimeout(done, 600))
      if (!this.#valid(token)) return this.close()
      const next = (this.#port = this.#newPort())
      const result = await next.connect(this.#profile, previous)
      if (!this.#valid(token)) return this.close()
      if (!result.ok || !this.#format || next.closed)
        return this.close(
          result.message || '无法恢复语音，请重新连接。',
          !!result.activationRequired,
          'reconnectFailed',
        )
      this.#recovering = false
      recordCall('restored')
      this.#state('ready', true)
    } catch {
      this.close('无法恢复语音，请重新连接。', false, 'reconnectFailed')
    }
  }
  #receive(event: BrowserEvent) {
    if (this.closed) return
    if (!this.#events.live()) return this.close()
    if (event.type === 'state') {
      if (event.phase === 'ready') this.#format = event.format
      else if (event.phase === 'error' || event.phase === 'offline') {
        // A goodbye, rejected handshake, invalid message or intentional
        // disconnect must not trigger a redial. Stop on a flapping link.
        if (
          event.phase === 'error' &&
          event.failure &&
          this.#gate &&
          !this.#recovering &&
          performance.now() - this.#lastRecovery > 30000
        ) {
          void this.#recover(event.failure)
        } else
          this.close(
            event.message,
            false,
            this.#recovering
              ? 'reconnectFailed'
              : event.phase === 'error' && event.failure
                ? 'transport'
                : 'ended',
          )
      }
      return
    }
    if (event.type === 'ended') return this.close('小智已结束通话。', false, 'ended')
    if (event.type === 'caption' && event.speaker === 'child' && this.#phase === 'hearing') {
      // During barge-in the previous device may still emit STT while recording.
      if (!this.#interrupted) this.#events.caption('child', event.text)
      return
    }
    if (!this.#format || !['waiting', 'speaking'].includes(this.#phase)) return
    const token = this.#epoch
    try {
      if (event.type === 'caption') {
        if (this.#announcement || (this.#typedTurn && event.speaker === 'child')) return
        const text = event.text.trim()
        if (!text) return
        this.#events.caption(event.speaker, text)
      } else if (event.type === 'speaking') {
        if (event.active) {
          this.#player?.close()
          this.#player = new Downlink(
            this.#format.sampleRate,
            this.#format.frameMs,
            () => this.#error(token),
            this.#gate?.playback,
          )
          this.#state('speaking')
        } else void this.#drain(token)
      } else if (event.type === 'audio') {
        this.#player?.read(event.data)
      }
    } catch {
      this.#error(token)
    }
  }
}
