// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { Playback } from './playback.ts'
import { fromBase64, toBase64 } from '../native.ts'

/** Three 20 ms PCM frames form one raw Opus packet for WebSocket v1. */
export class Uplink {
  #codec: AudioEncoder
  #frame = new Int16Array(960)
  #samples = 0
  #time = 0
  #pending: Promise<void> = Promise.resolve()
  #closed = false
  #failed = false
  constructor(write: (packet: string) => Promise<void>, onError: () => void) {
    const fail = () => {
      if (!this.#closed && !this.#failed) {
        this.#failed = true
        onError()
      }
    }
    this.#codec = new AudioEncoder({
      error: fail,
      output: (chunk) => {
        if (this.#closed) return
        const packet = new Uint8Array(chunk.byteLength)
        chunk.copyTo(packet)
        this.#pending = this.#pending
          .then(async () => {
            if (!this.#closed && !this.#failed) await write(toBase64(packet))
          })
          .catch(fail)
      },
    })
    this.#codec.configure({
      codec: 'opus',
      numberOfChannels: 1,
      sampleRate: 16000,
      bitrate: 24000,
      opus: { frameDuration: 60000, format: 'opus' },
    })
  }
  write(frame: Int16Array) {
    if (this.#closed || this.#failed) return
    if (frame.length !== 320) throw Error('需要 20 ms 单声道音频帧')
    this.#frame.set(frame, this.#samples)
    this.#samples += frame.length
    if (this.#samples === 960) this.#encode()
  }
  #encode() {
    const audio = new AudioData({
      format: 's16',
      sampleRate: 16000,
      numberOfFrames: 960,
      numberOfChannels: 1,
      timestamp: this.#time,
      data: this.#frame,
    })
    try {
      this.#codec.encode(audio)
    } finally {
      audio.close()
    }
    this.#time += 60_000
    this.#samples = 0
    this.#frame.fill(0)
  }
  async finish() {
    if (this.#closed) return
    if (this.#samples) this.#encode()
    await this.#codec.flush()
    await this.#pending
    this.close()
  }
  close() {
    this.#closed = true
    this.#frame.fill(0)
    if (this.#codec.state !== 'closed') this.#codec.close()
  }
}

/** Decode Opus to the sample rate actually reported by WebCodecs, including 48 kHz decoders. */
export class Downlink {
  #audible = false
  get audible() {
    return this.#audible
  }
  #codec: AudioDecoder
  #audio: AudioContext
  #owned: boolean
  #sources = new Set<AudioBufferSourceNode>()
  #drained?: () => void
  #cursor = 0
  #time = 0
  #duration: number
  #closed = false
  constructor(
    sampleRate: number,
    frameMs: number,
    onError: () => void,
    playback?: Playback,
    onAudible?: () => void,
  ) {
    this.#owned = !playback
    const context = (this.#audio = playback?.context ?? new AudioContext({ latencyHint: 'interactive' }))
    void context.resume().catch(onError)
    this.#duration = frameMs * 1000
    this.#codec = new AudioDecoder({
      error: onError,
      output: (audio) => {
        try {
          if (this.#closed) return
          const pcm = new Float32Array(audio.numberOfFrames)
          audio.copyTo(pcm, { planeIndex: 0, format: 'f32-planar' })
          const first = !this.#audible && pcm.some((v) => Math.abs(v) > 0.003)
          const buffer = context.createBuffer(1, pcm.length, audio.sampleRate)
          buffer.copyToChannel(pcm, 0)
          const source = context.createBufferSource()
          source.buffer = buffer
          source.connect(playback?.bus ?? context.destination)
          source.onended = () => {
            source.disconnect()
            this.#sources.delete(source)
            if (!this.#sources.size) this.#drained?.()
          }
          this.#sources.add(source)
          this.#cursor = Math.max(context.currentTime + 0.012, this.#cursor)
          if (this.#cursor - context.currentTime > 12) {
            onError()
            return
          }
          source.start(this.#cursor)
          this.#cursor += buffer.duration
          if (first) {
            this.#audible = true
            onAudible?.()
          }
        } finally {
          audio.close()
        }
      },
    })
    this.#codec.configure({ codec: 'opus', numberOfChannels: 1, sampleRate })
  }
  read(data: string) {
    if (this.#closed) return
    this.#codec.decode(
      new EncodedAudioChunk({ data: fromBase64(data), type: 'key', timestamp: this.#time }),
    )
    this.#time += this.#duration
  }
  async drain() {
    if (this.#closed) return
    await this.#codec.flush()
    if (this.#closed || !this.#sources.size) return
    await new Promise<void>((resolve) => {
      this.#drained = resolve
    })
  }
  close() {
    if (this.#closed) return
    this.#closed = true
    if (this.#codec.state !== 'closed') this.#codec.close()
    for (const source of this.#sources) {
      source.stop()
      source.disconnect()
    }
    this.#sources.clear()
    this.#drained?.()
    this.#drained = undefined
    if (this.#owned) void this.#audio.close().catch(() => {})
  }
}
