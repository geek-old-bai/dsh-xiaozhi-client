// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { Runtime } from 'sherpa-onnx/sherpa-onnx-wasm-nodejs.js'

export type SpeakerStream = {
  acceptWaveform(sampleRate: number, samples: Float32Array): void
  inputFinished(): void
  isReady(): boolean
  compute(): Float32Array
  free(): void
}

export type SpeakerExtractor = {
  dim: number
  createStream(): SpeakerStream
  free(): void
}

type Config = {
  model: string
  numThreads?: number
  provider?: 'cpu'
  debug?: number
}

/** Same ABI as the sherpa-onnx speaker diarization JS binding, but exposes
 * the standalone speaker embedding extractor added by the vendored wasm. */
export function createSpeakerEmbeddingExtractor(runtime: Runtime, config: Config): SpeakerExtractor {
  const provider = config.provider ?? 'cpu'
  const modelLen = runtime.lengthBytesUTF8(config.model) + 1
  const providerLen = runtime.lengthBytesUTF8(provider) + 1
  const buffer = runtime._malloc(modelLen + providerLen)
  const ptr = runtime._malloc(4 * 4)
  let handle = 0
  try {
    runtime.stringToUTF8(config.model, buffer, modelLen)
    runtime.stringToUTF8(provider, buffer + modelLen, providerLen)
    let offset = 0
    runtime.setValue(ptr + offset, buffer, 'i8*')
    offset += 4
    runtime.setValue(ptr + offset, config.numThreads ?? 1, 'i32')
    offset += 4
    runtime.setValue(ptr + offset, config.debug ?? 0, 'i32')
    offset += 4
    runtime.setValue(ptr + offset, buffer + modelLen, 'i8*')
    handle = runtime._SherpaOnnxCreateSpeakerEmbeddingExtractor(ptr)
  } finally {
    runtime._free(ptr)
    runtime._free(buffer)
  }
  if (!handle) throw new Error('无法加载声纹模型。')
  const dim = runtime._SherpaOnnxSpeakerEmbeddingExtractorDim(handle)
  if (!dim) {
    runtime._SherpaOnnxDestroySpeakerEmbeddingExtractor(handle)
    throw new Error('声纹模型维度无效。')
  }
  let freed = false
  const extractor: SpeakerExtractor = {
    dim,
    createStream() {
      if (freed) throw new Error('声纹提取器已释放。')
      const stream = runtime._SherpaOnnxSpeakerEmbeddingExtractorCreateStream(handle)
      if (!stream) throw new Error('无法创建声纹流。')
      let open = true
      return {
        acceptWaveform(sampleRate, samples) {
          if (!open) throw new Error('声纹流已释放。')
          const n = samples.length
          const p = runtime._malloc(n * 4)
          try {
            runtime.HEAPF32.set(samples, p >> 2)
            runtime._SherpaOnnxOnlineStreamAcceptWaveform(stream, sampleRate, p, n)
          } finally {
            runtime._free(p)
          }
        },
        inputFinished() {
          if (!open) throw new Error('声纹流已释放。')
          runtime._SherpaOnnxOnlineStreamInputFinished(stream)
        },
        isReady() {
          if (!open) return false
          return runtime._SherpaOnnxSpeakerEmbeddingExtractorIsReady(handle, stream) === 1
        },
        compute() {
          if (!open) throw new Error('声纹流已释放。')
          const p = runtime._SherpaOnnxSpeakerEmbeddingExtractorComputeEmbedding(handle, stream)
          if (!p) throw new Error('声纹提取失败。')
          try {
            return runtime.HEAPF32.slice(p >> 2, (p >> 2) + dim)
          } finally {
            runtime._SherpaOnnxSpeakerEmbeddingExtractorDestroyEmbedding(p)
          }
        },
        free() {
          if (!open) return
          open = false
          runtime._SherpaOnnxDestroyOnlineStream(stream)
        },
      }
    },
    free() {
      if (freed) return
      freed = true
      runtime._SherpaOnnxDestroySpeakerEmbeddingExtractor(handle)
    },
  }
  return extractor
}
