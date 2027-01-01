// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { createRequire } from 'node:module'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { SpeechResult } from '../voice-contract.ts'
import { kokoroSpeak } from './kokoro-host.ts'
import { modelsDir, senseFiles, type LocalInference } from './native-models.ts'

type Stream = { acceptWaveform(input: { samples: Float32Array; sampleRate: number }): void }
type Decoder = { createStream(): Stream; decodeAsync(stream: Stream): Promise<{ text?: string }> }
type Sherpa = { OfflineRecognizer: { createAsync(config: object): Promise<Decoder> } }
let loading: Promise<Decoder> | undefined
async function recognizer() {
  const dir = modelsDir()
  for (const [file, size, expected] of senseFiles) {
    const hash = createHash('sha256')
    const reader = createReadStream(join(dir, file))
    let total = 0
    for await (const chunk of reader) {
      total += chunk.length
      if (total > size) throw Error('模型大小不符')
      hash.update(chunk)
    }
    if (total !== size || hash.digest('hex') !== expected) throw Error('SenseVoice 文件校验未通过')
  }
  const lib = createRequire(import.meta.url)('sherpa-onnx-node') as Sherpa
  return lib.OfflineRecognizer.createAsync({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      senseVoice: { model: join(dir, senseFiles[0][0]), language: 'auto', useInverseTextNormalization: 1 },
      tokens: join(dir, senseFiles[1][0]),
      numThreads: 2,
      provider: 'cpu',
      debug: 0,
    },
  })
}
async function transcribe(pcm: Buffer): Promise<SpeechResult> {
  if (!Buffer.isBuffer(pcm) || pcm.length < 3200 || pcm.length > 480000 || pcm.length % 2)
    return { ok: false }
  const samples = new Float32Array(pcm.length / 2)
  try {
    for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2) / 32768
    const decoder = await (loading ??= recognizer())
    const stream = decoder.createStream()
    stream.acceptWaveform({ samples, sampleRate: 16000 })
    const value = await decoder.decodeAsync(stream)
    const line = value.text?.trim()
    if (typeof line !== 'string' || line.length > 480 || /[\p{Cc}\p{Cf}]/u.test(line)) return { ok: false }
    return { ok: true, asr: 'sensevoice', text: line }
  } finally {
    pcm.fill(0)
    samples.fill(0)
  }
}

if (!process.send) throw Error('需要本地语音宿主')
process.once('disconnect', () => process.exit(0))
process.on('message', async ({ id, input }: { id: number; input: LocalInference }) => {
  let result: SpeechResult | undefined
  try {
    if (input.op === 'prepare-asr') {
      await (loading ??= recognizer())
      result = { ok: true, asr: 'sensevoice' }
    } else if (input.op === 'asr') result = await transcribe(Buffer.from(input.data, 'base64'))
    else if (input.op === 'tts')
      result = await kokoroSpeak(input.text, input.language, input.slow, new AbortController().signal)
  } catch {
    if (input.op !== 'tts') loading = undefined
  }
  if (process.connected) process.send?.({ id, result: result ?? { ok: false } }, () => {})
})
