// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { voiceprintMinimumSeconds } from './voiceprint.ts'

export type RetryCause = 'soft' | 'short' | 'unclear' | 'engine'
export type RetryHint = { text: string; speak: boolean }

/** The similarity score is not a volume meter. Compare the strongest
 * 20 ms speech frames (~ -33 dBFS), not the mean including VAD silence. */
export function retryCause(clip: Int16Array, score?: number, voicedSamples = clip.length): RetryCause {
  if (!Number.isFinite(score) || !clip.length) return 'engine'
  let loudest = 0
  for (let i = 0; i < clip.length; i += 320) {
    let energy = 0
    const end = Math.min(i + 320, clip.length)
    for (let j = i; j < end; j++) energy += clip[j] * clip[j]
    loudest = Math.max(loudest, energy / (end - i))
  }
  if (loudest > 0 && loudest < 720 * 720) return 'soft'
  if (voicedSamples < 16000 * voiceprintMinimumSeconds) return 'short'
  return 'unclear'
}
export function voiceRetry(cause: RetryCause) {
  switch (cause) {
    case 'soft':
      return '我刚才没听清。可以稍微大声一点，再说一遍吗？'
    case 'short':
      return '我只听到一点点。慢慢说，我在听呢。'
    case 'engine':
      return '我这边暂时听不清。可以先打字，或请大人帮忙看看语音设置。'
    case 'unclear':
      return '我刚才没听清。靠近一点，再说一遍好吗？'
  }
}
/** One helper per capture. No logs, no score in the UI, no persistent state.
 * After two spoken hints, leave room for a reply, even with a TV nearby. */
export function retryPrompts(now = () => performance.now()) {
  let last = -Infinity,
    spoken = -Infinity,
    attempts = 0
  return {
    accepted() {
      attempts = 0
    },
    next(cause: RetryCause): RetryHint | undefined {
      const time = now()
      if (time - last < 2600) return
      if (time - last >= 45000) attempts = 0
      last = time
      const speak = cause !== 'engine' && time - spoken >= 10000 && attempts < 2
      const alternative = attempts >= 1 && cause !== 'engine'
      const text = alternative ? '别着急，我在听。也可以点一点，或者打字告诉我。' : voiceRetry(cause)
      if (speak) {
        attempts++
        spoken = time
      }
      return { text, speak }
    },
  }
}
