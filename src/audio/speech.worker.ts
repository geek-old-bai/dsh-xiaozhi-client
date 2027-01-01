// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import initSherpa, { type Runtime } from 'sherpa-onnx/sherpa-onnx-wasm-nodejs.js'
import { createKws, type Spotter, type KeywordStream } from 'sherpa-onnx/sherpa-onnx-kws.js'
import { createVad, type Detector } from 'sherpa-onnx/sherpa-onnx-vad.js'
import {
  createOnlineRecognizer,
  type OnlineRecognizer,
  type OnlineStream,
} from 'sherpa-onnx/sherpa-onnx-asr.js'
import { createEcho } from './aec3.ts'
import { ReturnPath } from './return-path.ts'
import { keywordLine } from './mandarin.ts'
import { unpack, type Request, type Reply, type Analysis, type Weights } from './protocol.ts'
import type { AudioSettings } from './settings.ts'
import { createSpeakerEmbeddingExtractor, type SpeakerExtractor } from './speaker.ts'

const profiles = {
  strict: { threshold: 0.8, minSpeechDuration: 0.192 },
  balanced: { threshold: 0.72, minSpeechDuration: 0.192 },
  fast: { threshold: 0.6, minSpeechDuration: 0.16 },
}
function detector(runtime: Runtime, profile: AudioSettings['profile']) {
  const vad = createVad(runtime, {
    sileroVad: {
      model: '/vad',
      ...profiles[profile],
      minSilenceDuration: 0.128,
      windowSize: 512,
      maxSpeechDuration: 20,
    },
    sampleRate: 16000,
    bufferSizeInSeconds: 24,
    numThreads: 1,
    provider: 'cpu',
    debug: 0,
  })
  if (!vad.handle) throw Error()
  return vad
}
function detect(vad: Detector, frame: Float32Array) {
  vad.acceptWaveform(frame)
  const speech = vad.isDetected()
  while (!vad.isEmpty()) vad.pop()
  return speech
}
const invalidWord = Error('Unsupported wake word')
async function engine(config: AudioSettings, bytes: ArrayBuffer, weights: Weights, localPlayback = false) {
  const [, wasm, apm] = unpack(bytes)
  const {
    vad,
    encoder,
    decoder,
    joiner,
    tokens,
    speaker,
    streamEncoder,
    streamDecoder,
    streamJoiner,
    streamTokens,
  } = weights
  const echo = config.echo === 'aec3' ? createEcho(apm) : undefined
  const path = echo ? new ReturnPath(localPlayback) : undefined
  const sherpa = config.wake === 'sherpa'
  let primary: Detector | undefined
  let quick: Detector | undefined
  let spotter: Spotter | undefined
  let stream: KeywordStream | undefined
  let embedder: SpeakerExtractor | undefined
  let recognizer: OnlineRecognizer | undefined
  let draft: OnlineStream | undefined
  if (config.vad === 'silero' || sherpa || speaker || config.streaming) {
    if ((config.vad === 'silero' || sherpa) && !vad) throw Error()
    if (sherpa && !tokens) throw Error()
    const word = sherpa && tokens ? keywordLine(config.word, tokens) : ''
    if (sherpa && !word) throw invalidWord
    const mod = await initSherpa({ wasmBinary: wasm, print: () => {}, printErr: () => {} })
    if (vad) mod.FS.writeFile('/vad', vad)
    if (config.vad === 'silero') primary = detector(mod, config.profile)
    // Early evidence can turn down playback or confirm a keyword. It cannot
    // start an upload, open a dictation or interrupt a conversation on its own.
    if (sherpa || (config.duck && vad) || primary)
      quick = primary && config.profile === 'fast' ? primary : detector(mod, 'fast')
    if (vad) mod.FS.unlink('/vad')
    if (speaker) {
      mod.FS.writeFile('/speaker', speaker)
      embedder = createSpeakerEmbeddingExtractor(mod, {
        model: '/speaker',
        numThreads: 1,
        debug: 0,
        provider: 'cpu',
      })
      mod.FS.unlink('/speaker')
    }
    if (config.streaming) {
      if (!streamEncoder || !streamDecoder || !streamJoiner || !streamTokens) throw Error()
      const models = {
        '/stream-encoder': streamEncoder,
        '/stream-decoder': streamDecoder,
        '/stream-joiner': streamJoiner,
        '/stream-tokens': streamTokens,
      }
      for (const [key, data] of Object.entries(models)) mod.FS.writeFile(key, data)
      try {
        recognizer = createOnlineRecognizer(mod, {
          featConfig: { sampleRate: 16000, featureDim: 80 },
          modelConfig: {
            transducer: {
              encoder: '/stream-encoder',
              decoder: '/stream-decoder',
              joiner: '/stream-joiner',
            },
            tokens: '/stream-tokens',
            provider: 'cpu',
            numThreads: 1,
            debug: 0,
          },
          decodingMethod: 'greedy_search',
          maxActivePaths: 4,
          // Drafts end when the VoiceGate ends the utterance, not on silence.
          enableEndpoint: 0,
          rule1MinTrailingSilence: 2.4,
          rule2MinTrailingSilence: 1.2,
          rule3MinUtteranceLength: 20,
        })
        if (!recognizer.handle) throw Error()
      } finally {
        for (const key of Object.keys(models)) mod.FS.unlink(key)
      }
    }
    if (word) {
      if (!encoder || !decoder || !joiner || !tokens) throw Error()
      const models = { encoder, decoder, joiner, tokens }
      for (const [key, data] of Object.entries(models)) mod.FS.writeFile('/' + key, data)
      spotter = createKws(mod, {
        featConfig: { samplingRate: 16000, featureDim: 80 },
        modelConfig: {
          transducer: { encoder: '/encoder', decoder: '/decoder', joiner: '/joiner' },
          tokens: '/tokens',
          provider: 'cpu',
          numThreads: 1,
          debug: 0,
        },
        keywords: word,
        keywordsScore: 1,
        keywordsThreshold: config.kwsThreshold / 100,
        maxActivePaths: 4,
        numTrailingBlanks: 1,
      })
      if (!spotter.handle) throw Error()
      for (const key of Object.keys(models)) mod.FS.unlink('/' + key)
    }
  }
  let recent = 0
  let discard = 0
  const frame = new Float32Array(320)
  let pending: Float32Array[] = []
  let draftText = ''
  const closeDraft = () => {
    draft?.free()
    draft = undefined
    draftText = ''
  }
  const dropPending = () => {
    for (const f of pending) f.fill(0)
    pending = []
  }
  const feed = (input: Float32Array) => {
    if (!recognizer || !draft) return
    draft.acceptWaveform(16000, input)
    while (recognizer.isReady(draft)) recognizer.decode(draft)
  }
  return {
    reset() {
      stream?.free()
      stream = undefined
      closeDraft()
      dropPending()
      for (const v of new Set([primary, quick])) {
        v?.clear()
        v?.reset()
      }
      recent = 0
      // Preserve the adapted room filter but exclude its sub-20 ms latency
      // after a privacy boundary. Nothing from the old turn enters the next.
      path?.clear()
      discard = echo ? 2 : 0
      frame.fill(0)
    },
    draftStart() {
      if (!recognizer) throw Error()
      closeDraft()
      const next = recognizer.createStream()
      if (!next.handle) throw Error()
      draft = next
      // Feed the frames that preceded onset (including the onset pre-roll).
      for (const f of pending) feed(f)
      dropPending()
    },
    draftReset() {
      closeDraft()
      dropPending()
    },
    process({ pcm, ref, armed }: Extract<Request, { op: 'frame' }>): Analysis {
      if (pcm.length !== 320 || ref.length !== 320 || !ref.every(Number.isFinite)) throw Error()
      const render = ref.some((v) => Math.abs(v) > 0.0002)
      for (let i = 0; i < 320; i++) frame[i] = pcm[i] / 32768
      path?.reference(frame, ref)
      echo?.(frame, ref)
      if (discard > 0) {
        frame.fill(0)
        discard--
      }
      for (let i = 0; i < 320; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(frame[i] * 32768)))
      const voice = primary ? detect(primary, frame) : false
      const early = quick && quick !== primary ? detect(quick, frame) : voice
      recent = early || voice ? 30 : Math.max(0, recent - 1)
      let keyword = false
      if (armed && spotter) {
        stream ??= spotter.createStream()
        if (!stream.handle) throw Error()
        stream.acceptWaveform(16000, frame)
        while (spotter.isReady(stream)) {
          spotter.decode(stream)
          const result = spotter.getResult(stream)
          if (result.keyword) {
            keyword ||= result.keyword === config.word && recent > 0
            spotter.reset(stream)
          }
        }
      }
      let partial: string | undefined
      if (recognizer) {
        if (draft) {
          feed(frame)
          const text = (recognizer.getResult(draft).text ?? '').trim().slice(0, 240)
          if (text !== draftText) {
            draftText = text
            partial = text
          }
        } else if (!armed) {
          // Keep at most the 900 ms pre-roll used by the Silero segmenter.
          pending.push(frame.slice())
          if (pending.length > 45) pending.shift()?.fill(0)
        }
      }
      return {
        voice,
        early,
        keyword,
        render,
        ...(partial === undefined ? {} : { partial }),
      }
    },
    embed(pcm: Int16Array): Float32Array {
      if (!embedder) throw Error()
      const f32 = new Float32Array(pcm.length)
      for (let i = 0; i < pcm.length; i++) f32[i] = pcm[i] / 32768
      const stream = embedder.createStream()
      try {
        stream.acceptWaveform(16000, f32)
        stream.inputFinished()
        if (!stream.isReady()) throw Error()
        return stream.compute()
      } finally {
        stream.free()
      }
    },
  }
}

// This dedicated worker owns all WASM memory for exactly one capture scope.
// The renderer terminates it on cancellation, loss, timeout or plugin unload.
let current: Awaited<ReturnType<typeof engine>> | undefined
const send = (value: Reply) =>
  self.postMessage(value, { transfer: value.op === 'result' ? [value.pcm.buffer] : [] })
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.op === 'open') {
      current = await engine(data.config, data.bytes, data.weights, data.localPlayback)
      send({ op: 'ready' })
    } else if (!current) throw Error()
    else if (data.op === 'reset') current.reset()
    else if (data.op === 'draft-start') current.draftStart()
    else if (data.op === 'draft-reset') current.draftReset()
    else if (data.op === 'embed') {
      let embedding: Float32Array<ArrayBuffer>
      try {
        embedding = current.embed(data.pcm) as Float32Array<ArrayBuffer>
      } catch {
        self.postMessage({ op: 'error', reason: 'embed', id: data.id } as Reply)
        return
      }
      self.postMessage({ op: 'embedding', id: data.id, embedding } as Reply, {
        transfer: [embedding.buffer],
      })
    } else {
      const analysis = current.process(data)
      send({ op: 'result', epoch: data.epoch, seq: data.seq, pcm: data.pcm, analysis })
    }
  } catch (error) {
    send({ op: 'error', reason: error === invalidWord ? 'word' : current ? 'frame' : 'model' })
  }
}
