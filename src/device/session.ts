// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { ensure, record, type Identity, type Endpoint } from './bootstrap.ts'
import { validWakeWord, validChat } from '../voice-contract.ts'
import type { DeviceMcp } from '../mcp/device.ts'
import type { McpEvent } from '../mcp/device.ts'

export type AudioFormat = { sampleRate: number; frameMs: number }
export type VoiceEvent =
  | { type: 'caption'; speaker: 'child' | 'device'; text: string }
  | { type: 'speaking'; active: boolean }
  | { type: 'audio'; bytes: Uint8Array }
  | { type: 'ended' }
export type ConnectionPhase = 'offline' | 'ota' | 'connecting' | 'hello' | 'ready' | 'retrying' | 'error'
export type Status = {
  type: 'state'
  phase: ConnectionPhase
  message: string
  format?: AudioFormat
  failure?: 'socket' | 'bridge'
}
export type DeviceEvent = Status | VoiceEvent | McpEvent

export function socketHeaders(
  identity: Identity,
  endpoint: Endpoint,
  official = endpoint.url.startsWith('wss:'),
) {
  const result: Record<string, string> = {
    'Protocol-Version': '1',
    // Official firmware formats the same six bytes with lower-case hex on WSS.
    // Local emulators keep their previous, upper-case OTA representation.
    'Device-Id': official ? identity.deviceId.toLowerCase() : identity.deviceId,
    'Client-Id': identity.clientId,
  }
  if (endpoint.token)
    result.Authorization = endpoint.token.startsWith('Bearer ') ? endpoint.token : 'Bearer ' + endpoint.token
  return result
}
export function greeting(enableTools = false) {
  return {
    type: 'hello',
    version: 1,
    transport: 'websocket',
    features: enableTools ? { mcp: true, mcp_20260728: true } : { mcp: false },
    audio_params: { format: 'opus', sample_rate: 16000, channels: 1, frame_duration: 60 },
  }
}
export function acceptHello(payload: unknown) {
  const { type, transport, session_id, audio_params } = record(payload)
  const audio = record(audio_params)
  ensure(
    type === 'hello' &&
      transport === 'websocket' &&
      typeof session_id === 'string' &&
      /^[\w.-]{1,128}$/.test(session_id),
    'HELLO',
    '未取得有效会话',
  )
  ensure(
    audio.format === 'opus' &&
      (audio.channels ?? 1) === 1 &&
      typeof audio.sample_rate === 'number' &&
      [16000, 24000, 48000].includes(audio.sample_rate) &&
      typeof audio.frame_duration === 'number' &&
      [10, 20, 40, 60].includes(audio.frame_duration),
    'FORMAT',
    '该连接使用的音频格式暂不支持',
  )
  return { id: session_id, format: { sampleRate: audio.sample_rate, frameMs: audio.frame_duration } }
}

/** One instance belongs to exactly one acknowledged connection. */
export class DeviceTurn {
  #id: string
  #write: (data: string | Uint8Array) => void
  #push: (event: VoiceEvent) => void
  #listening = false
  #accept = false
  #speaking = false
  #wake = false
  #typed = false
  #selfHosted: boolean
  #lastWord = ''
  #valid = true
  #mcp?: DeviceMcp

  constructor(
    id: string,
    write: (data: string | Uint8Array) => void,
    push: (event: VoiceEvent) => void,
    mcp?: DeviceMcp,
    selfHosted = false,
  ) {
    this.#selfHosted = selfHosted
    this.#mcp = mcp
    this.#id = id
    this.#write = write
    this.#push = push
  }
  #json(packet: object) {
    ensure(this.#valid, 'CLOSED', '连接已断开')
    this.#write(JSON.stringify({ session_id: this.#id, ...packet }))
  }
  /** Text detection is a notification. It never opens a microphone or MCP turn. */
  detect(word: string) {
    ensure(validWakeWord(word), 'WORD', '唤醒词格式无效')
    ensure(!this.#listening && !this.#accept, 'ORDER', '请先结束上一轮')
    this.#mcp?.end()
    this.#lastWord = word
    this.#wake = this.#accept = true
    this.#json({ type: 'listen', state: 'detect', text: word })
  }
  /** Best-effort text notification. It is not a wake, a tool turn or a delivery acknowledgement. */
  reportText(text: string) {
    ensure(
      !this.#selfHosted && !this.#listening && !this.#accept && !!text.trim() && text.length <= 256,
      'ORDER',
      '回执通道不可用',
    )
    this.#json({ type: 'text', text })
  }
  /** xiaozhi-esp32-server extension. Never open a tool turn for automatic announcements. */
  message(text: string, announcement = false) {
    ensure(this.#selfHosted && !this.#listening && !this.#accept, 'ORDER', '当前不能发送文字')
    ensure(announcement ? !!text.trim() && text.length <= 256 : validChat(text), 'TEXT', '文字格式无效')
    if (announcement) this.#mcp?.end()
    else {
      this.#mcp?.listen()
      this.#mcp?.finish()
    }
    this.#typed = this.#accept = true
    try {
      this.#json({
        type: 'listen',
        state: 'detect',
        text: announcement ? '[device_call]' + text : text.trim(),
      })
    } catch (error) {
      this.#typed = this.#accept = false
      this.#mcp?.end()
      throw error
    }
  }
  start() {
    ensure(!this.#listening, 'ORDER', '当前已经在听')
    if (this.#speaking || this.#accept) this.abort()
    this.#mcp?.listen()
    this.#json({ type: 'listen', state: 'start', mode: 'manual' })
    this.#listening = this.#accept = true
  }
  audio(bytes: Uint8Array) {
    ensure(this.#valid && this.#listening, 'ORDER', '请先开始说话')
    ensure(bytes.length > 0 && bytes.length <= 4096, 'SIZE', '语音帧长度无效')
    this.#write(bytes)
  }
  finish() {
    ensure(this.#listening, 'ORDER', '当前没有在听')
    this.#json({ type: 'listen', state: 'stop' })
    this.#mcp?.finish()
    this.#listening = false
  }
  abort(reason?: 'wake_word_detected') {
    this.#mcp?.end()
    this.#typed = this.#wake = this.#accept = this.#listening = this.#speaking = false
    this.#json({ type: 'abort', ...(reason === 'wake_word_detected' ? { reason } : {}) })
    this.#push({ type: 'speaking', active: false })
  }
  receive(value: unknown) {
    if (!this.#valid) return
    if (value instanceof Uint8Array) {
      if (this.#accept && this.#speaking && value.length > 0 && value.length <= 4096)
        this.#push({ type: 'audio', bytes: value })
      return
    }
    const { type, state, text, session_id } = record(value)
    if (session_id != null && session_id !== this.#id) return
    if (type === 'mcp') {
      this.#mcp?.receive(record(value))
      return
    }
    if (type === 'goodbye') {
      this.dispose()
      this.#push({ type: 'ended' })
      return
    }
    if (!this.#accept) return
    // A manual turn has no reply until listen:stop. Late TTS from a cancelled turn
    // must never silence the recording indicator or take over the new microphone.
    if (this.#listening && type === 'tts') return
    // A detect echo is never an instruction, even if it arrives during the next listen.
    if (
      type === 'stt' &&
      (this.#typed ||
        this.#wake ||
        (this.#lastWord &&
          typeof text === 'string' &&
          text.replace(/[\s，。！？,.!?、]/gu, '') === this.#lastWord))
    )
      return
    // Captions never invoke tools.
    if (type === 'tts' && (state === 'start' || state === 'stop')) {
      this.#speaking = state === 'start'
      if (!this.#speaking && !this.#listening) {
        this.#mcp?.end()
        this.#typed = this.#wake = this.#accept = false
      }
      this.#push({ type: 'speaking', active: this.#speaking })
    } else if (
      typeof text === 'string' &&
      text.length <= 512 &&
      (type === 'stt' || (type === 'tts' && state === 'sentence_start'))
    ) {
      this.#push({ type: 'caption', speaker: type === 'stt' ? 'child' : 'device', text })
    }
  }
  dispose() {
    this.#mcp?.close()
    this.#lastWord = ''
    this.#typed = this.#wake = this.#accept = this.#listening = this.#speaking = this.#valid = false
  }
}
