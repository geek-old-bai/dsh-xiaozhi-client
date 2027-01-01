// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

/** Short-phrase comparison on the current renderer. A template is a sequence
 * of acoustic features, not an identity check. No disk, network or ASR. */
import { AudioSetupError } from './settings.ts'
const fftSize = 512,
  windowSize = 400,
  hop = 160,
  bands = 26,
  coefficients = 13
const cosine = Float64Array.from({ length: fftSize / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / fftSize))
const sine = Float64Array.from(cosine, (_, i) => Math.sin((2 * Math.PI * i) / fftSize))
const hamming = Float64Array.from(
  { length: windowSize },
  (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (windowSize - 1)),
)
const slots = Array.from({ length: bands + 2 }, (_, i) => {
  const a = Math.log1p(100 / 700),
    b = Math.log1p(7600 / 700)
  return Math.round((fftSize * 700 * Math.expm1(a + (i * (b - a)) / (bands + 1))) / 16000)
})
const dct = Array.from({ length: coefficients }, (_, i) =>
  Float64Array.from({ length: bands }, (_, j) => Math.cos((Math.PI * (j + 0.5) * (i + 1)) / bands)),
)

function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < fftSize; i++) {
    let bit = fftSize / 2
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
    if (i < j) {
      const v = re[i]
      re[i] = re[j]
      re[j] = v
    }
  }
  for (let size = 2; size <= fftSize; size *= 2) {
    const half = size / 2
    for (let i = 0; i < fftSize; i += size)
      for (let k = 0; k < half; k++) {
        const a = i + k,
          b = a + half,
          angle = (k * fftSize) / size
        const x = cosine[angle] * re[b] + sine[angle] * im[b],
          y = cosine[angle] * im[b] - sine[angle] * re[b]
        re[b] = re[a] - x
        im[b] = im[a] - y
        re[a] += x
        im[a] += y
      }
  }
}

// Normalize level and trim the VAD lead and trailing quiet frames.
export function extractPhrase(pcm: Int16Array) {
  if (pcm.length < 4800 || pcm.length > 80000) return
  const frames = Math.floor((pcm.length - windowSize) / hop) + 1
  const power = Float64Array.from({ length: frames }, (_, i) => {
    let sum = 0
    for (let j = i * hop; j < i * hop + windowSize; j++) sum += pcm[j] ** 2
    return sum / windowSize
  })
  const max = Math.max(...power)
  const floor = Math.max(max * 0.003, 70 ** 2)
  let from = 0,
    to = frames - 1
  while (from < frames && power[from] < floor) from++
  while (to >= from && power[to] < floor) to--
  if (to - from < 25 || to - from > 340) return
  const result: Float32Array[] = []
  const re = new Float64Array(fftSize),
    im = new Float64Array(fftSize),
    logs = new Float64Array(bands)
  for (let i = from; i <= to; i++) {
    re.fill(0)
    im.fill(0)
    const offset = i * hop
    for (let j = 0; j < windowSize; j++) {
      const k = offset + j
      re[j] = hamming[j] * (pcm[k] - 0.97 * (pcm[k - 1] ?? 0))
    }
    fft(re, im)
    for (let j = 0; j <= fftSize / 2; j++) re[j] = re[j] ** 2 + im[j] ** 2
    for (let j = 0; j < bands; j++) {
      const a = slots[j],
        b = slots[j + 1],
        c = slots[j + 2]
      let total = 0
      for (let k = a; k < b; k++) total += (re[k] * (k - a)) / (b - a)
      for (let k = b; k < c; k++) total += (re[k] * (c - k)) / (c - b)
      logs[j] = Math.log(total + max * 0.02)
    }
    const frame = new Float32Array(coefficients + 1)
    for (let k = 0; k < coefficients; k++) {
      for (let j = 0; j < bands; j++) frame[k] += logs[j] * dct[k][j]
      frame[k] *= Math.sqrt(2 / bands)
    }
    frame[coefficients] = Math.log(Math.max(0.0001, power[i] / max))
    result.push(frame)
  }
  // Per-utterance cepstral mean subtraction reduces constant channel coloration.
  for (let k = 0; k <= coefficients; k++) {
    const avg = result.reduce((n, f) => n + f[k], 0) / result.length
    for (const frame of result) frame[k] -= avg
  }
  for (const frame of result) {
    const norm = Math.max(0.01, Math.hypot(...frame))
    for (let k = 0; k < frame.length; k++) frame[k] /= norm
  }
  return result
}

/** Banded dynamic time warping. Enforce full endpoints, penalize repetitions
 * and reject extreme stretch instead of matching a fragment of a command. */
function similarity(a: Float32Array[], b: Float32Array[]) {
  const n = a.length,
    m = b.length
  if (n / m < 0.6 || n / m > 1.68) return 0
  let prev = new Float64Array(m + 1).fill(Infinity)
  let row = new Float64Array(m + 1)
  prev[0] = 0
  for (let i = 1; i <= n; i++) {
    row.fill(Infinity)
    const center = (i * m) / n,
      width = Math.ceil(m * 0.23)
    for (let j = Math.max(1, Math.floor(center - width)); j <= Math.min(m, center + width); j++) {
      let dot = 0
      for (let k = 0; k < a[i - 1].length; k++) dot += a[i - 1][k] * b[j - 1][k]
      // A wrong final syllable must not be masked by an identical prefix.
      const cost = Math.max(0, 1 - dot) ** 2
      row[j] = Math.min(prev[j - 1] + 2 * cost, prev[j] + cost + 0.0036, row[j - 1] + cost + 0.0036)
    }
    const last = prev
    prev = row
    row = last
  }
  return Math.max(0, 1 - Math.sqrt(prev[m] / (n + m)))
}

export class PhraseTemplate {
  #model?: Float32Array[]
  #word = ''
  get word() {
    return this.#word
  }
  /** Move a tested draft only after the preferences have been written. */
  adopt(source: PhraseTemplate) {
    if (source === this) return
    if (!source.#model) throw new AudioSetupError('请先录入唤醒词。')
    this.clear()
    this.#word = source.#word
    this.#model = source.#model
    source.#word = ''
    source.#model = undefined
  }
  learn(word: string, pcm: Int16Array) {
    const model = extractPhrase(pcm)
    if (!model) throw new AudioSetupError('没有录到清楚的短语。请单独说一次唤醒词，再试一次。')
    this.clear()
    this.#model = model
    this.#word = word
  }
  match(word: string, pcm: Int16Array) {
    if (!this.#model || this.#word !== word)
      throw new AudioSetupError('请先在语音设置中录入本次使用的唤醒词。')
    const features = extractPhrase(pcm)
    if (!features) return 0
    try {
      return similarity(this.#model, features)
    } finally {
      for (const frame of features) frame.fill(0)
    }
  }
  clear() {
    if (this.#model) for (const frame of this.#model) frame.fill(0)
    this.#model = undefined
    this.#word = ''
  }
}
