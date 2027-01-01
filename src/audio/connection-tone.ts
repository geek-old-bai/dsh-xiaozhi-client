// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { Playback } from './playback.ts'

/** A short, local two-note cue, distinct from the wake-up sweep. The
 * rounded attack and release avoid clicks on headphones. */
export const connectionDuration = 0.224
export function connectionSamples(rate: number) {
  const samples = new Float32Array(Math.round(rate * connectionDuration))
  function note(start: number, frequency: number, duration: number, volume: number) {
    const first = Math.round(start * rate)
    const count = Math.round(duration * rate)
    const fade = Math.round(0.009 * rate)
    for (let i = 0; i < count && first + i < samples.length; i++) {
      const t = i / rate
      const env = Math.sin(Math.PI * 0.5 * Math.min(1, i / fade, (count - 1 - i) / (2 * fade))) ** 2
      const phase = t * 2 * Math.PI * frequency
      samples[first + i] +=
        volume * env * Math.exp((-2.9 * t) / duration) * (Math.sin(phase) + 0.09 * Math.sin(2 * phase))
    }
  }
  note(0, 587.33, 0.128, 0.067)
  note(0.082, 880, 0.142, 0.061)
  return samples
}

/** Reuse this call's playback and echo reference. Never create an audio
 * context just to signal readiness and never hold the mic for a chime. */
export function playConnectionTone(output: Playback | undefined) {
  if (!output || output.context.state !== 'running') return false
  let node: AudioBufferSourceNode | undefined
  try {
    const { context, bus } = output
    const samples = connectionSamples(context.sampleRate)
    const buffer = context.createBuffer(1, samples.length, context.sampleRate)
    buffer.copyToChannel(samples, 0)
    const source = (node = context.createBufferSource())
    source.buffer = buffer
    source.connect(bus)
    source.onended = () => source.disconnect()
    source.start()
    return true
  } catch {
    try {
      node?.disconnect()
    } catch {}
    return false
  }
}
