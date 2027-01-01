// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { fromBase64 } from '../native.ts'
import { speech } from '../voice-client.ts'

/** The device protocol carries a user turn as 16 kHz Opus. Do not put chat
 * messages in a wake-word event or allow a remote audio URL. This reads only
 * the canonical PCM wave produced by our own local speech handler. */
export const messageLimit = 120
export function pcmForTurn(bytes: Uint8Array): Int16Array | 'long' | 'invalid' {
  if (bytes.length <= 44 || bytes.length % 2 !== 0) return 'invalid'
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  if (
    data.getUint32(0) !== 0x52494646 ||
    data.getUint32(8) !== 0x57415645 ||
    data.getUint32(12) !== 0x666d7420 ||
    data.getUint32(36) !== 0x64617461 ||
    data.getUint32(4, true) !== bytes.length - 8 ||
    data.getUint32(16, true) !== 16 ||
    data.getUint16(20, true) !== 1 ||
    data.getUint16(22, true) !== 1 ||
    data.getUint32(24, true) !== 16000 ||
    data.getUint32(28, true) !== 32000 ||
    data.getUint16(32, true) !== 2 ||
    data.getUint16(34, true) !== 16 ||
    data.getUint32(40, true) !== bytes.length - 44
  )
    return 'invalid'
  const length = (bytes.length - 44) / 2
  // One bounded utterance with a short lead and tail. Never truncate a message.
  if (length > 16000 * 14.5) return 'long'
  const samples = new Int16Array((Math.ceil(length / 320) + 18) * 320)
  let audible = false
  for (let i = 0; i < length; i++) {
    const sample = data.getInt16(44 + i * 2, true)
    samples[i + 1280] = sample
    if (Math.abs(sample) > 200) audible = true
  }
  return audible ? samples : 'invalid'
}

export async function typedAudio(text: string, signal: AbortSignal): Promise<Int16Array | string> {
  if (text.length > messageLimit || !text.trim()) return '请发一条简短的消息。'
  const language = /[A-Za-z]/.test(text) && !/\p{Script=Han}/u.test(text) ? 'en-US' : 'zh-CN'
  const response = await speech({ op: 'speak', text, language }, signal)
  if (signal.aborted) return '已取消。'
  if (!response.ok || !response.data)
    return (
      response.message ||
      '本机没有可用的' + (language === 'en-US' ? '英文' : '中文') + '声音。请检查 Windows 语音设置。'
    )
  const bytes = fromBase64(response.data)
  try {
    const data = pcmForTurn(bytes)
    if (data === 'long') return '合成后超过 14.5 秒。请分成两句发送，原句没有发出。'
    if (data === 'invalid') return '没能合成这句话，请试试输入中文或英文。'
    return data
  } finally {
    bytes.fill(0)
  }
}
