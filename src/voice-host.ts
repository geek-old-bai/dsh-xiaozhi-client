// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { NativeModels } from './audio/native-models.ts'
import { LocalSpeech, wave } from './speech.ts'
import { MacSpeech } from './mac-speech.ts'
import { kokoroSpeak, kokoroStatus, startKokoroInstall } from './audio/kokoro-host.ts'
import {
  voiceRevision,
  clientVersion,
  validWakeWord,
  validAsr,
  isRecord,
  plainAudio,
  maxSpeechBody,
  SPEECH_TAG,
  type SpeechResult,
} from './voice-contract.ts'

export type VoiceHandler = (request: Request) => Promise<Response>
const noCache = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const reject = (status: number) => new Response(null, { status, headers: noCache })

/** Only exact, authenticated DSH Fetch routes are registered. Reject form posts and cross-origin clients. */
export function voiceHandler(
  tag: string,
  maxBytes: number,
  run: (input: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>,
  lifetime?: AbortSignal,
): VoiceHandler {
  return async (request) => {
    const { headers, signal } = request
    const site = headers.get('sec-fetch-site')
    if (
      request.method !== 'POST' ||
      headers.get('x-xiaozhi-voice') !== tag ||
      (site !== null && site !== 'same-origin') ||
      new URL(request.url).search ||
      signal.aborted
    )
      return reject(403)
    if (headers.get('content-type') !== 'application/json') return reject(415)
    if (Number(headers.get('content-length')) > maxBytes) return reject(413)
    let msg: unknown
    try {
      const bytes = await request.arrayBuffer()
      if (bytes.byteLength > maxBytes) return reject(413)
      msg = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    } catch {
      return reject(400)
    }
    if (!isRecord(msg) || typeof msg.op !== 'string' || signal.aborted) return reject(400)
    // Report route availability without starting SAPI, creating an identity or making a connection.
    if (msg.op === 'probe') {
      if (Object.keys(msg).length !== 1 || lifetime?.aborted) return reject(400)
      return Response.json(
        { ok: true, channel: tag, revision: voiceRevision, version: clientVersion },
        { headers: noCache },
      )
    }
    try {
      const result = await run(msg, signal)
      if (signal.aborted) return reject(408)
      return result === undefined ? reject(400) : Response.json(result, { headers: noCache })
    } catch {
      return reject(503)
    }
  }
}

type Engine = Pick<LocalSpeech, 'ready' | 'recognize' | 'close' | 'closed'> & {
  synthesize(
    text: string,
    language: 'zh-CN' | 'en-US',
    slow: boolean,
    signal?: AbortSignal,
  ): Promise<Buffer | undefined>
} & Partial<Pick<LocalSpeech, 'dictate' | 'wake'>>
/** Subset of the DSH `speechToText` service used for the local companion. */
export type DshSpeech = {
  snapshot(): {
    providers: readonly { id: string; preparation?: { phase?: string } }[]
  }
  resolve(request: { audio: Uint8Array; providerId: string; language: string }): unknown
  transcribe(spec: unknown, signal: AbortSignal): Promise<{ text?: string }>
}
/** Subset of the DSH `textToSpeech` registry used for DSH cloud readout. */
export type DshTts = {
  snapshot(): {
    selected: string
    providers: readonly {
      id: string
      availability?: { phase?: string }
      audio: { sampleRate: number }
      maxCharacters: number
    }[]
  }
  resolve(request: { text: string; voice?: string }): unknown
  synthesize(spec: unknown, signal: AbortSignal): AsyncIterable<Uint8Array>
}
const localSpeechProvider = 'sensevoice-local'
const localSpeechLanguage = 'zh'
function providerRecordable(phase: string | undefined) {
  return phase === 'ready' || phase === 'standby' || phase === 'waking'
}
/** Keep a consistent amount of silence at the input to SAPI. Different
 * VAD and speaker-model latencies can shift the first analysis frame. Work
 * only on the short local recognition copy and preserve quiet consonants. */
export function alignedSpeech(pcm: Buffer) {
  const unit = 32 // bytes per millisecond, mono 16-bit PCM at 16 kHz
  let start = 0,
    end = pcm.length
  while (start < end && Math.abs(pcm.readInt16LE(start)) < 50) start += 2
  if (start === end) return pcm
  while (end > start && Math.abs(pcm.readInt16LE(end - 2)) < 50) end -= 2
  // Only trim continuous near-silence, and retain the real signal either
  // side of it. Do not amplify or change any speech samples.
  const from = Math.max(0, start - 160 * unit)
  const to = Math.min(pcm.length, end + 200 * unit)
  const size = end - start + 360 * unit
  if (size > 480000) return pcm
  const output = Buffer.alloc(size)
  pcm.copy(output, 160 * unit - (start - from), from, to)
  return output
}

export function createSpeechHandler(
  lifetime: AbortSignal,
  create: () => Engine = () => (process.platform === 'darwin' ? new MacSpeech() : new LocalSpeech()),
  dsh?: () => DshSpeech | undefined,
  tts?: () => DshTts | undefined,
  native?: Pick<NativeModels, 'hasSenseVoice' | 'infer'>,
) {
  let engine: Engine | undefined
  let idle: ReturnType<typeof setTimeout> | undefined
  let busy = 0
  function close() {
    clearTimeout(idle)
    engine?.close()
    engine = undefined
  }
  lifetime.addEventListener('abort', close, { once: true })
  // Microphone PCM stays in memory. Only macOS synthesized output needs a temporary WAV.
  const run = async (
    input: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<SpeechResult | undefined> => {
    const { op, data, text, language, slow } = input
    const requestedEngine = input.engine
    const keys = Object.keys(input)
    if (op === 'info') {
      if (keys.length !== 1) return
    } else if (op === 'companion-info' || op === 'transcribe') {
      if (
        !validAsr(input.asr) ||
        (op === 'companion-info'
          ? keys.length !== 2
          : keys.length !== (input.commandsOnly === true ? 4 : 3) || !plainAudio(data, 640000))
      )
        return
    } else if (op === 'tts-info') {
      if (keys.length !== 1) return
    } else if (op === 'kokoro-info' || op === 'kokoro-download') {
      if (keys.length !== 1) return
    } else if (op === 'speak-dsh') {
      if (keys.length !== 2 || typeof text !== 'string' || !text.trim() || text.length > 1000) return
    } else if (op === 'wake') {
      if (keys.length !== 3 || !validWakeWord(input.word) || !plainAudio(data, 213336)) return
    } else if (op === 'recognize' || op === 'command' || op === 'dictate') {
      if (keys.length !== 2 || !plainAudio(data, op === 'dictate' ? 640000 : 213336)) return
    } else if (op === 'speak') {
      if (
        keys.some((k) => !['op', 'text', 'language', 'slow', 'engine'].includes(k)) ||
        (requestedEngine !== undefined && requestedEngine !== 'kokoro') ||
        typeof text !== 'string' ||
        !text.trim() ||
        text.length > 160 ||
        (language !== 'zh-CN' && language !== 'en-US') ||
        (slow !== undefined && typeof slow !== 'boolean')
      )
        return
    } else return
    if (lifetime.aborted || signal.aborted || busy >= 4) return { ok: false }
    let pcm: Buffer | undefined
    const fullLength = op === 'dictate' || op === 'transcribe'
    if (op === 'recognize' || op === 'command' || fullLength || op === 'wake') {
      pcm = Buffer.from(data as string, 'base64')
      if (pcm.length < 3200 || pcm.length > (fullLength ? 480000 : 160000) || pcm.length % 2) {
        pcm.fill(0)
        return
      }
    }
    busy++
    clearTimeout(idle)
    try {
      if (op === 'kokoro-info') return { ok: true, kokoro: kokoroStatus() }
      if (op === 'kokoro-download') return { ok: true, kokoro: startKokoroInstall(lifetime) }
      if (op === 'tts-info') return { ok: true, dshSpeak: dshTtsReady() }
      if (op === 'speak-dsh') {
        const spoken = await dshSpeak(text as string, signal)
        if (spoken) return spoken
        return { ok: false, message: 'DSH 云端朗读尚未就绪，请启用 DSH 朗读并登录 DeepSeek。' }
      }
      if (op === 'speak' && requestedEngine === 'kokoro') {
        if (native && kokoroStatus().installed) {
          const voice = await native.infer(
            {
              op: 'tts',
              text: text as string,
              language: language as 'zh-CN' | 'en-US',
              slow: slow === true,
            },
            signal,
          )
          return voice ?? { ok: false, message: 'Kokoro 本机朗读暂时不可用，请检查本机模型和运行环境。' }
        }
        const result = await kokoroSpeak(
          text as string,
          language as 'zh-CN' | 'en-US',
          slow === true,
          signal,
        )
        return result ?? { ok: false }
      }
      // SenseVoice is independent of SAPI. Do not wait for Windows to
      // initialize (or require Windows to be installed) on this path.
      if ((op === 'companion-info' || op === 'transcribe') && input.asr !== 'windows') {
        if (op === 'companion-info' && commandReady()) return { ok: true, asr: 'sensevoice' }
        if (op === 'transcribe' && pcm && commandReady()) {
          const line = await dshCommand(pcm, signal, 480)
          if (signal.aborted || lifetime.aborted) return { ok: false }
          if (line !== undefined) return { ok: true, text: line, asr: 'sensevoice' }
        }
        if (native?.hasSenseVoice && !signal.aborted && !lifetime.aborted) {
          if (op === 'companion-info') {
            const ready = await native.infer({ op: 'prepare-asr' }, signal)
            if (signal.aborted || lifetime.aborted) return { ok: false }
            if (ready?.ok) return { ok: true, asr: 'sensevoice' }
          }
          if (pcm) {
            const answer = await native.infer({ op: 'asr', data: data as string }, signal)
            if (signal.aborted || lifetime.aborted) return { ok: false }
            if (answer?.ok) return answer
          }
        }
        if (input.asr === 'sensevoice') return { ok: false }
      }
      if (!engine || engine.closed) engine = create()
      const worker = engine
      const available = await worker.ready()
      if (signal.aborted || lifetime.aborted || worker.closed) return { ok: false }
      if (op === 'companion-info')
        return available.recognition && worker.dictate ? { ok: true, asr: 'windows' } : { ok: false }
      if (op === 'info')
        return {
          ok: true,
          ...available,
          ...(commandReady() ? { commands: true } : {}),
        }
      if (op === 'speak') {
        const sample = await worker.synthesize(
          text as string,
          language as 'zh-CN' | 'en-US',
          slow === true,
          signal,
        )
        if (!sample) {
          if (worker instanceof MacSpeech) {
            const english = language === 'en-US'
            const installed = english ? available.english : available.speech
            return {
              ok: false,
              message: installed
                ? 'macOS 系统声音合成失败。请在系统设置中搜索「系统声音」，试听或更换声音。'
                : 'Mac 没有可用的' +
                  (english ? '英文' : '普通话') +
                  '声音。请在系统设置中搜索「系统声音」，添加对应语言的声音。',
            }
          }
          return { ok: false }
        }
        try {
          if (lifetime.aborted || signal.aborted) return { ok: false }
          return { ok: true, data: wave(sample).toString('base64') }
        } finally {
          sample.fill(0)
        }
      }
      if (op === 'command' && pcm) {
        // Local companion: prefer DSH's local SenseVoice provider (CPU). Only
        // the host-local provider is pinned; never the cloud ASR provider.
        const text = await dshCommand(pcm, signal)
        if (text !== undefined) {
          pcm.fill(0)
          return { ok: true, text }
        }
      }
      if (!pcm || !available.recognition) return { ok: false }
      if (op === 'wake') {
        const confidence = await worker.wake?.(pcm, input.word as string)
        if (
          typeof confidence !== 'number' ||
          !Number.isFinite(confidence) ||
          confidence < 0 ||
          confidence > 1 ||
          worker.closed ||
          signal.aborted ||
          lifetime.aborted
        )
          return { ok: false }
        // Never send a transcript or a task to a caller waiting for a wake word.
        return { ok: true, confidence }
      }
      if (fullLength) {
        if (op === 'transcribe') {
          const aligned = alignedSpeech(pcm)
          if (aligned !== pcm) pcm.fill(0)
          pcm = aligned
        }
        const text = await worker.dictate?.(pcm)
        if (
          typeof text !== 'string' ||
          text.length > 480 ||
          worker.closed ||
          signal.aborted ||
          lifetime.aborted
        )
          return { ok: false }
        if (op === 'transcribe') return { ok: true, asr: 'windows', text: text.trim() }
        return { ok: true, text }
      }
      const result = await worker.recognize(pcm)
      if (worker.closed || lifetime.aborted || signal.aborted) return { ok: false }
      return {
        ok: true,
        text: result && Number.isFinite(result.confidence) && result.confidence >= 0.68 ? result.text : '',
      }
    } finally {
      pcm?.fill(0)
      busy--
      if (!busy && !lifetime.aborted) idle = setTimeout(close, 90000).unref()
    }
  }
  function commandReady() {
    try {
      const service = dsh?.()
      if (!service) return false
      const provider = service.snapshot().providers.find((p) => p.id === localSpeechProvider)
      return !!provider && providerRecordable(provider.preparation?.phase)
    } catch {
      return false
    }
  }
  function dshTtsReady() {
    try {
      const service = tts?.()
      if (!service) return false
      const snapshot = service.snapshot()
      const provider = snapshot.providers.find((item) => item.id === snapshot.selected)
      return provider?.availability?.phase === 'ready'
    } catch {
      return false
    }
  }
  async function dshSpeak(text: string, signal: AbortSignal): Promise<SpeechResult | undefined> {
    try {
      const service = tts?.()
      if (!service || !dshTtsReady()) return undefined
      const snapshot = service.snapshot()
      const provider = snapshot.providers.find((item) => item.id === snapshot.selected)
      if (!provider || text.length > provider.maxCharacters) return undefined
      const spec = service.resolve({ text })
      const scope = AbortSignal.any([signal, AbortSignal.timeout(90000)])
      const parts: Buffer[] = []
      let total = 0
      for await (const chunk of service.synthesize(spec, scope)) {
        if (!(chunk instanceof Uint8Array) || !chunk.length) return undefined
        total += chunk.byteLength
        if (total > 6_000_000) return undefined
        parts.push(Buffer.from(chunk))
      }
      if (!total || total % 2 || lifetime.aborted || signal.aborted) return undefined
      const pcm = Buffer.concat(parts, total)
      try {
        return { ok: true, data: wave(pcm, provider.audio.sampleRate).toString('base64') }
      } finally {
        pcm.fill(0)
      }
    } catch {
      return undefined
    }
  }
  async function dshCommand(pcm: Buffer, signal: AbortSignal, limit = 80): Promise<string | undefined> {
    if (!commandReady()) return undefined
    try {
      const service = dsh?.()
      if (!service) return undefined
      const audio = new Uint8Array(wave(pcm))
      try {
        const spec = service.resolve({
          audio,
          providerId: localSpeechProvider,
          language: localSpeechLanguage,
        })
        const transcript = await service.transcribe(
          spec,
          AbortSignal.any([signal, lifetime, AbortSignal.timeout(9000)]),
        )
        if (typeof transcript?.text !== 'string' || signal.aborted || lifetime.aborted) return
        const text = transcript.text.trim()
        if (limit === 80) return text.slice(0, 80) || undefined
        return text.length <= limit && !/[\p{Cc}\p{Cf}]/u.test(text) ? text : ''
      } finally {
        audio.fill(0, 44)
      }
    } catch {
      return undefined
    }
  }
  return voiceHandler(SPEECH_TAG, maxSpeechBody, run, lifetime)
}
