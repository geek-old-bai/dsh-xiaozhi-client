// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { ServerProfile } from '../types/ui.d.ts'
import manifest from '../package.json' with { type: 'json' }
import { OTA_CHANNEL } from './official-contract.ts'

export const SPEECH_PATH = OTA_CHANNEL + '/local-speech'
export const DEVICE_PATH = OTA_CHANNEL + '/voice-device'
export const MODEL_PATH = OTA_CHANNEL + '/offline-model'
export const MODEL_VAD_TAG = 'xiaozhi-silero-ms-v1'
export const MODEL_TAG = 'xiaozhi-zipformer-v1'
export const MODEL_SPEAKER_TAG = 'xiaozhi-speaker-v1'
export const MODEL_STREAM_TAG = 'xiaozhi-stream-asr-v1'
export const SPEECH_TAG = 'windows-speech-v1'
export const DEVICE_TAG = 'xiaozhi-device-v1'
export const MODEL_SPEAKER_MIRROR_TAG = 'xiaozhi-speaker-mirror-v1'
export const MODEL_STREAM_MIRROR_TAG = 'xiaozhi-stream-asr-mirror-v1'
export const MODEL_PROBE_TAG = 'xiaozhi-model-probe-v1'
export const clientVersion = manifest.version
// Shared wire contract. Product releases change independently of the ABI.
export const voiceRevision = '0.6.0'
export const maxSpeechBody = 642000
export const maxDeviceBody = 8192
export type VoiceTarget = ServerProfile | { kind: 'local'; ota: string; wsPort?: number }
export type VoiceOperation = 'listen' | 'opus' | 'finish' | 'abort'

export function serverProfile(value: unknown): ServerProfile | undefined {
  if (!isRecord(value)) return
  if (value.kind === 'official' && Object.keys(value).length === 1) return { kind: 'official' }
  if (value.kind !== 'selfHosted' || Object.keys(value).length !== 2 || typeof value.ota !== 'string') return
  const raw = value.ota.trim()
  if (raw.length > 512 || !/^https?:\/\/[^\s\\@?#]+$/i.test(raw)) return
  try {
    const url = new URL(raw)
    if (
      !url.hostname ||
      url.hostname.replace(/\.$/, '') === 'api.tenclass.net' ||
      url.port === '0' ||
      !/\/xiaozhi\/ota\/?$/.test(url.pathname)
    )
      return
    if (url.protocol === 'http:' && !privateHost(url.hostname)) return
    return { kind: 'selfHosted', ota: url.href }
  } catch {
    return
  }
}
export function privateHost(hostname: string) {
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return true
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return false
  const [a, b] = hostname.split('.').map(Number)
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

export function validChat(text: unknown): text is string {
  return validDeviceText(text) && !text.trimStart().startsWith('[device_call]')
}

export function validDeviceText(text: unknown): text is string {
  return (
    typeof text === 'string' &&
    text.length <= 120 &&
    !!text.trim() &&
    !/[\p{Cc}\p{Cs}]/u.test(text.replace(/[\r\n\t]/g, ''))
  )
}

export type CompanionAsr = 'auto' | 'sensevoice' | 'windows'
export function validAsr(value: unknown): value is CompanionAsr {
  return value === 'auto' || value === 'sensevoice' || value === 'windows'
}

export type SpeechRequest =
  | { op: 'info' }
  | { op: 'tts-info' }
  | { op: 'kokoro-info' }
  | { op: 'kokoro-download' }
  | { op: 'speak-dsh'; text: string }
  | { op: 'wake'; word: string; data: string }
  | {
      op: 'speak'
      text: string
      language: 'zh-CN' | 'en-US'
      slow?: boolean
      engine?: 'kokoro'
    }
  | { op: 'command'; data: string }
  | { op: 'companion-info'; asr: CompanionAsr }
  | { op: 'transcribe'; asr: CompanionAsr; data: string; commandsOnly?: true }
  | { op: 'recognize' | 'dictate'; data: string }

export type SpeechResult = {
  ok: boolean
  confidence?: number
  message?: string
  speech?: boolean
  english?: boolean
  recognition?: boolean
  /** DSH local speech provider (sensevoice-local) can transcribe companion commands. */
  commands?: boolean
  asr?: Exclude<CompanionAsr, 'auto'>
  /** DSH text-to-speech (cloud provider) is ready for verbatim readout. */
  dshSpeak?: boolean
  data?: string
  text?: string
  kokoro?: KokoroStatus
}
export type KokoroStatus = {
  source?: '官方' | 'gh-proxy.com'
  installed: boolean
  installing: boolean
  phase: 'idle' | 'downloading' | 'extracting' | 'verifying' | 'done' | 'error'
  loaded: number
  size: number
  error?: string
}

export function validWakeWord(word: unknown): word is string {
  return typeof word === 'string' && /^[\u4e00-\u9fff]{3,8}$/u.test(word)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function plainAudio(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= max &&
    value.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
}
