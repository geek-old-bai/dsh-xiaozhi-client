// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

// This file is built separately by scripts/build.ts and loaded into a browser AudioWorklet.
export {}
declare const currentFrame: number
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(id: string, processor: typeof AudioWorkletProcessor): void
class Frames extends AudioWorkletProcessor {
  private frame = new Int16Array(320)
  private ref = new Float32Array(320)
  private offset = 0
  private first = 0
  process(inputs: Float32Array[][]) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    const render = inputs[1]?.[0]
    for (let i = 0; i < channel.length; i++) {
      if (!this.offset) this.first = currentFrame + i
      this.ref[this.offset] = render?.[i] ?? 0
      this.frame[this.offset++] = Math.round(Math.max(-1, Math.min(1, channel[i])) * 32767)
      if (this.offset === this.frame.length) {
        this.port.postMessage({ pcm: this.frame, ref: this.ref, first: this.first }, [
          this.frame.buffer,
          this.ref.buffer,
        ])
        this.ref = new Float32Array(320)
        this.frame = new Int16Array(320)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('xiaozhi-frames', Frames)
