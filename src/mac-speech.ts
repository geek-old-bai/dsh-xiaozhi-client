// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rmdir, stat, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

type Language = 'zh-CN' | 'en-US'
type Voices = Partial<Record<Language, string>>
type Say = (args: string[], input: string, signal: AbortSignal) => Promise<string>

// Keep the entire display name, e.g. "Tingting (Enhanced)". The sample text after # is not a locale.
export function macVoices(list: string): Voices {
  const voices: Voices = {}
  const rank: Partial<Record<Language, number>> = {}
  for (const row of list.split(/\r?\n/)) {
    const m = /^\s*([^#]+?)\s+(zh|en)[_-]([a-z]{2})\s*(?:#.*)?$/i.exec(row)
    if (!m || m[1].startsWith('-') || m[1] === '?' || /[\p{Cc}]/u.test(m[1])) continue
    const region = m[3].toUpperCase()
    const lang = m[2].toLowerCase() === 'zh' ? 'zh-CN' : 'en-US'
    if (lang === 'zh-CN' && !['CN', 'SG', 'TW'].includes(region)) continue
    const score = lang.endsWith(region) ? 2 : 1
    if (score > (rank[lang] ?? 0)) {
      voices[lang] = m[1]
      rank[lang] = score
    }
  }
  return voices
}

// Core Audio may include JUNK, LIST or other chunks before the PCM payload.
export function macPcm(wav: Buffer): Buffer | undefined {
  if (
    wav.length < 44 ||
    wav.toString('ascii', 0, 4) !== 'RIFF' ||
    wav.toString('ascii', 8, 12) !== 'WAVE' ||
    wav.readUInt32LE(4) + 8 !== wav.length
  )
    return
  let format = false
  for (let pos = 12; pos + 8 <= wav.length; ) {
    const kind = wav.toString('ascii', pos, pos + 4),
      size = wav.readUInt32LE(pos + 4),
      start = pos + 8
    if (start + size > wav.length) return
    if (kind === 'fmt ') {
      if (
        size < 16 ||
        wav.readUInt16LE(start) !== 1 ||
        wav.readUInt16LE(start + 2) !== 1 ||
        wav.readUInt32LE(start + 4) !== 16000 ||
        wav.readUInt16LE(start + 12) !== 2 ||
        wav.readUInt16LE(start + 14) !== 16
      )
        return
      format = true
    }
    if (kind === 'data' && format && size > 320 && size <= 1200000 && size % 2 === 0)
      return Buffer.from(wav.subarray(start, start + size))
    pos = start + size + (size % 2)
  }
  return
}

const systemSay: Say = (args, input, signal) =>
  new Promise((resolve, reject) => {
    const child = execFile(
      '/usr/bin/say',
      args,
      { encoding: 'utf8', signal, timeout: 12000, maxBuffer: 512 * 1024 },
      (error, out) => (error ? reject(error) : resolve(out)),
    )
    child.stdin?.on('error', () => {}).end(input)
  })

export class MacSpeech {
  #say: Say
  #life = new AbortController()
  #voices?: Promise<Voices>
  constructor(say: Say = systemSay) {
    this.#say = say
  }
  get closed() {
    return this.#life.signal.aborted
  }
  close() {
    this.#life.abort()
  }
  async ready() {
    const voices = await (this.#voices ??= this.#say(['-v', '?'], '', this.#life.signal)
      .then(macVoices)
      .catch(() => ({}) as Voices))
    return { speech: !!voices['zh-CN'], english: !!voices['en-US'], recognition: false }
  }
  async recognize() {
    return undefined
  }
  async synthesize(text: string, language: Language = 'zh-CN', slow = false, signal?: AbortSignal) {
    if (this.closed || signal?.aborted || !text.trim() || text.length > 160) return
    await this.ready()
    const voice = (await this.#voices)?.[language]
    const stop = signal ? AbortSignal.any([this.#life.signal, signal]) : this.#life.signal
    if (!voice || stop.aborted) {
      if (!voice) this.#voices = undefined
      return
    }
    let folder: string | undefined, file: string | undefined, bytes: Buffer | undefined
    try {
      // say requires a seekable output file. mkdtemp creates a private directory per utterance.
      folder = await mkdtemp(join(tmpdir(), 'dsh-xz-'))
      file = join(folder, 'voice.wav')
      stop.throwIfAborted()
      await this.#say(
        [
          '-v',
          voice,
          ...(slow ? ['-r', '140'] : []),
          '-o',
          file,
          '--file-format=WAVE',
          '--data-format=LEI16@16000',
          '-f',
          '-',
        ],
        text.replaceAll('[[', '［［').replaceAll(']]', '］］'),
        stop,
      )
      if (stop.aborted || (await stat(file)).size > 1400000) return
      bytes = await readFile(file, { signal: stop })
      if (!stop.aborted) return macPcm(bytes)
    } catch {
      if (!stop.aborted) this.#voices = undefined
      return undefined
    } finally {
      bytes?.fill(0)
      if (file) await unlink(file).catch(() => {})
      if (folder) await rmdir(folder).catch(() => {})
    }
    return undefined
  }
}
