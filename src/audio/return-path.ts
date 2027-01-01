// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

/** With a headset, a loud render stream and a near-silent microphone, AEC3 can
 * suppress the first local words as residual echo. Estimate this isolated
 * path conservatively. Only adjust the reference supplied to AEC3, never the
 * speaker volume or VAD thresholds. All uplink audio still passes AEC3. */
const block = 80 // 20 ms at 4 kHz
const window = 3 * block
const history = 36 * block
const minEnergy = 320 * 0.0001 ** 2

function measure(frame: Float32Array, tail: Float32Array) {
  tail.copyWithin(0, block)
  let power = 0
  for (let i = 0; i < 320; i += 4) {
    const a = frame[i],
      b = frame[i + 1],
      c = frame[i + 2],
      d = frame[i + 3]
    power += a * a + b * b + c * c + d * d
    tail[tail.length - block + i / 4] = (a + b + c + d) * 0.25
  }
  return power
}

export class ReturnPath {
  #speaker = new Float32Array(history + window)
  #mic = new Float32Array(window)
  #isolated = false
  #age = 0
  #clean = 0
  #silence = 0
  #hold = 0
  #lag = -100
  #hits = 0
  #isolatedScale: number
  constructor(localPlayback = false) {
    // A loud local voice and a verified, almost silent return path can
    // otherwise keep suppressing the first syllable of a nearby speaker.
    this.#isolatedScale = localPlayback ? 0.001 : 0.035
  }
  // Normalized cross-correlation over the last 60 ms at delays up to
  // 720 ms, only while the candidate headset path is active.
  #related() {
    const a = this.#mic,
      b = this.#speaker
    let inputPower = 0,
      refPower = 0
    for (let i = 0; i < window; i++) {
      inputPower += a[i] * a[i]
      refPower += b[i] * b[i]
    }
    let best = 0,
      lag = -100
    if (inputPower < 1e-7) return false
    for (let i = 0; i <= history; i++) {
      if (i) refPower += b[i + window - 1] ** 2 - b[i - 1] ** 2
      if (refPower < 1e-6) continue
      let dot = 0
      for (let j = 0; j < window; j++) dot += a[j] * b[i + j]
      const score = (dot * dot) / (inputPower * refPower)
      if (score > best) {
        best = score
        lag = i
      }
    }
    const consistent = this.#lag >= 0 && Math.abs(lag - this.#lag) <= 2
    this.#hits = best > 0.64 ** 2 ? (consistent ? this.#hits + 1 : 1) : 0
    this.#lag = lag
    return best > 0.95 ** 2 || this.#hits >= 3
  }
  clear() {
    this.#hits = 0
    this.#lag = -100
    this.#speaker.fill(0)
    this.#mic.fill(0)
    this.#isolated = false
    this.#age = this.#clean = this.#silence = this.#hold = 0
  }
  reference(mic: Float32Array, ref: Float32Array) {
    const speaker = measure(ref, this.#speaker)
    const input = measure(mic, this.#mic)
    const active = speaker > 320 * 0.005 ** 2
    this.#silence = active ? 0 : this.#silence + 1
    if (this.#silence > 50) {
      this.#age = this.#clean = 0
      this.#isolated = false
    }
    if (this.#hold > 0) {
      this.#hold--
      return
    }
    if (!this.#isolated) {
      if (input > 320 * 0.0018 ** 2) {
        this.#age = this.#clean = 0
        return
      }
      if (active) this.#clean++
      if (this.#clean > 0) this.#age++
      // At least 240 ms to observe delayed returns, including 140 ms
      // of active playback. A single quiet gap cannot change this mode.
      if (this.#age < 12 || this.#clean < 7) return
      this.#isolated = true
    }
    if (input < minEnergy) this.#hits = 0
    if (input >= minEnergy && this.#related()) {
      this.#isolated = false
      this.#age = this.#clean = 0
      this.#hold = 100
      return
    }
    for (let i = 0; i < ref.length; i++) ref[i] *= this.#isolatedScale
  }
}
