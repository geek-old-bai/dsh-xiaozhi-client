// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { pinyin } from 'pinyin-pro'
import { validWakeWord } from '../voice-contract.ts'

/** WenetSpeech uses separate initials and tone-marked finals. Never pass
 * punctuation, special keyword syntax or a user-provided path to the engine. */
export function keywordLine(word: string, tokens: Uint8Array) {
  if (!validWakeWord(word)) return
  const vocab = new Set(
    new TextDecoder()
      .decode(tokens)
      .trim()
      .split(/\r?\n/)
      .map((v) => v.split(/\s+/)[0]),
  )
  const syllables = pinyin(word, { type: 'array', toneSandhi: false })
  if (syllables.length !== word.length) return
  const parts = syllables.flatMap((s) => {
    const first = s.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])/u)?.[0]
    return first ? [first, s.slice(first.length)] : [s]
  })
  if (!parts.every((v) => v && vocab.has(v))) return
  return parts.join(' ') + ' @' + word
}
