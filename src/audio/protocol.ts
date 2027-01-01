// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { AudioSettings } from './settings.ts'

export type Analysis = {
  voice: boolean
  early: boolean
  keyword: boolean
  render: boolean
  /** Live draft transcript from the streaming Zipformer; only sent when it changed. */
  partial?: string
}
export type WeightKey =
  | 'vad'
  | 'speaker'
  | 'encoder'
  | 'decoder'
  | 'joiner'
  | 'tokens'
  | 'streamEncoder'
  | 'streamDecoder'
  | 'streamJoiner'
  | 'streamTokens'
export type Weights = Partial<Record<WeightKey, Uint8Array<ArrayBuffer>>>
export type Samples = { pcm: Int16Array<ArrayBuffer>; ref: Float32Array<ArrayBuffer> }
export type Request =
  | { op: 'open'; bytes: ArrayBuffer; config: AudioSettings; weights: Weights; localPlayback?: boolean }
  | { op: 'reset' }
  | { op: 'draft-start' }
  | { op: 'draft-reset' }
  | { op: 'embed'; id: number; pcm: Int16Array<ArrayBuffer> }
  | ({ op: 'frame'; epoch: number; seq: number; armed: boolean } & Samples)
export type Reply =
  | { op: 'ready' }
  | { op: 'error'; reason: 'model' | 'word' | 'frame' }
  | { op: 'error'; reason: 'embed'; id: number }
  | { op: 'result'; epoch: number; seq: number; pcm: Int16Array<ArrayBuffer>; analysis: Analysis }
  | { op: 'embedding'; id: number; embedding: Float32Array<ArrayBuffer> }

export function unpack(bytes: ArrayBuffer) {
  // Speech worker, Sherpa runtime, WebRTC APM and unpack worker. No weights.
  const header = new DataView(bytes, 0, 16)
  const parts: Uint8Array<ArrayBuffer>[] = []
  let pos = header.byteLength
  for (let i = 0; i < 4; i++) {
    const size = header.getUint32(i * 4, true)
    if (!size || pos + size > bytes.byteLength) throw Error('Invalid acoustic asset')
    parts.push(new Uint8Array(bytes, pos, size))
    pos += size
  }
  if (pos !== bytes.byteLength) throw Error('Invalid acoustic package')
  return parts
}
