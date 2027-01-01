// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { frameSize } from './vad.ts'

/** Local wake preprocessing only. 20 ms frames, signed PCM at 16 kHz.
 * The isolated input always ends in silence. Estimate the room level from
 * the last 240 ms, keep the leading phonemes, shorten a pause in the word.
 * The caller owns and clears the entire backing array, including any tail. */
export function prepareKeyword(clip: Int16Array) {
  const count = clip.length / frameSize
  if (count < 14 || !Number.isInteger(count)) return { audio: clip, quiet: false }
  const levels: number[] = []
  let loudest = 0
  for (let i = 0; i < count; i++) {
    let total = 0
    for (let j = i * frameSize; j < (i + 1) * frameSize; j++) total += clip[j] * clip[j]
    const level = Math.sqrt(total / frameSize)
    loudest = Math.max(loudest, level)
    levels.push(level)
  }
  const floor = levels.slice(-12).sort((a, b) => a - b)[5]
  const silence = Math.max(24, floor * 1.7, loudest * 0.015)
  const first = levels.findIndex((v) => v > silence)
  const last = levels.findLastIndex((v) => v > silence)
  if (first < 0 || last - first < 6) return { audio: clip, quiet: false }
  let run = 0
  let dest = 0
  for (let i = Math.max(0, first - 7); i < Math.min(count, last + 15); i++) {
    if (levels[i] <= silence) run++
    else {
      // Retain 80 ms between syllables of “你好，小智”. Never join separate clips.
      if (run >= 9 && i - run > first) dest -= (run - 4) * frameSize
      run = 0
    }
    const scale = floor > 20 ? Math.max(0.06, 1 - (floor / Math.max(1, levels[i])) ** 2) : 1
    for (let j = i * frameSize; j < (i + 1) * frameSize; j++) clip[dest++] = Math.round(clip[j] * scale)
  }
  clip.fill(0, dest)
  const audio = clip.subarray(0, dest)
  let peak = 1
  for (const value of audio) peak = Math.max(peak, Math.abs(value))
  const gain = Math.min(10, 14800 / peak)
  if (gain > 1) for (let i = 0; i < audio.length; i++) audio[i] = Math.round(audio[i] * gain)
  return { audio, quiet: loudest < 1800 && floor < 200 }
}
