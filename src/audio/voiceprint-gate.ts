// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { retryCause } from './voiceprint-feedback.ts'
import { defaults } from './settings.ts'
import type { VoiceSessionHooks } from './gate.ts'
import { matchOwner, voiceprintMinimumSeconds, type VoiceprintOwner } from './voiceprint.ts'

export type VoiceprintEmbedder = (pcm: Int16Array) => Promise<Float32Array>

function unpaddedLength(clip: Int16Array) {
  const start = clip.findIndex((v) => v !== 0)
  return start < 0 ? 0 : clip.findLastIndex((v) => v !== 0) + 1 - start
}

/** Owner-only voiceprint gate. Holds start / stream / sustained / utterance
 * for the whole utterance; only a clip whose voiceprint matches the enrolled
 * owner is replayed to the consumer. A rejected clip never reaches ASR, a
 * cloud call or DSH, and cannot start a turn or barge in. */
export function createOwnerGate(
  hooks: VoiceSessionHooks,
  embedder: () => VoiceprintEmbedder | undefined,
  owner: VoiceprintOwner,
  threshold: number,
  cancelled?: () => boolean,
  interrupting?: () => boolean,
) {
  let held: { frames: Int16Array[]; sustained: boolean; interrupting: boolean } | undefined
  let generation = 0
  let checking: { clip: Int16Array; frames: Int16Array[] } | undefined
  const clear = () => {
    generation++
    checking?.clip.fill(0)
    checking?.frames.forEach((frame) => frame.fill(0))
    checking = undefined
    if (!held) return
    for (const frame of held.frames) frame.fill(0)
    held = undefined
  }
  const wrapped: VoiceSessionHooks = {
    ...hooks,
    invalidate() {
      clear()
      hooks.invalidate?.()
    },
    // A rejected pre-roll is not a barge-in and cannot stop playback.
    noise: clear,
    start: () => {
      clear()
      held = { frames: [], sustained: false, interrupting: !!interrupting?.() }
    },
    stream: (pcm) => {
      if (held) held.frames.push(pcm.slice())
    },
    sustained: () => {
      if (held) held.sustained = true
    },
    utterance: (clip, voicedSamples) => {
      const current = held
      held = undefined
      // Older callers supply raw PCM only. Ignore zero padding on both ends.
      // Live capture supplies a VAD count excluding pre-roll and inner pauses.
      const samples = voicedSamples ?? unpaddedLength(clip)
      // Playback may finish before the embedding arrives, or start while
      // the speaker is still talking. Protect either side of that boundary.
      const overlap = current?.interrupting || interrupting?.()
      const revision = ++generation
      const frames = current?.frames ?? []
      checking = { clip, frames }
      const drop = (score?: number) => {
        const cause = retryCause(clip, score, samples)
        clip.fill(0)
        frames.forEach((frame) => frame.fill(0))
        if (revision !== generation) return
        checking = undefined
        hooks.filtered?.(score, cause)
      }
      const embed = embedder()
      if (!embed) {
        drop()
        return
      }
      let pending: Promise<Float32Array>
      try {
        pending = embed(clip)
      } catch {
        drop()
        return
      }
      void pending
        .then((embedding) => {
          if (revision !== generation || cancelled?.() || hooks.blocked?.() || hooks.busy?.()) return drop()
          const base = overlap || interrupting?.() ? Math.max(defaults.voiceprintThreshold, threshold) : threshold
          const required = samples < 16000 * voiceprintMinimumSeconds ? Math.min(0.95, base + 0.1) : base
          const { match, score } = matchOwner(embedding, owner, required)
          if (!match) return drop(score)
          checking = undefined
          hooks.start()
          frames.forEach((frame) => hooks.stream?.(frame))
          if (current?.sustained) hooks.sustained?.()
          hooks.utterance(clip)
        })
        .catch(() => drop())
    },
  }
  return { hooks: wrapped, clear }
}
