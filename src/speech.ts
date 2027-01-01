// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { validWakeWord } from './voice-contract.ts'
const localGrammar = [
  '停止',
  '停',
  '退出语音',
  '关闭语音',
  '结束语音',
  '停一下',
  '暂停朗读',
  '停止朗读',
  '暂停一下',
  '打断',
  '先别说了',
]

type Capabilities = { speech: boolean; english: boolean; recognition: boolean }
type Job = { resolve: (s: string) => void; timer: ReturnType<typeof setTimeout> }
const unavailable = { speech: false, english: false, recognition: false }
const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64')

export function wave(pcm: Buffer, sampleRate = 16000) {
  const fmt = Buffer.alloc(44)
  fmt.write('RIFF', 0)
  fmt.writeUInt32LE(pcm.length + 36, 4)
  fmt.write('WAVEfmt ', 8)
  fmt.writeUInt32LE(16, 16)
  fmt.writeUInt16LE(1, 20)
  fmt.writeUInt16LE(1, 22)
  fmt.writeUInt32LE(sampleRate, 24)
  fmt.writeUInt32LE(sampleRate * 2, 28)
  fmt.writeUInt16LE(2, 32)
  fmt.writeUInt16LE(16, 34)
  fmt.write('data', 36)
  fmt.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([fmt, pcm])
}

/** SAPI is kept outside the DSH process. This adapter only accepts raw 16 kHz PCM and small fixed prompts. */
export class LocalSpeech {
  #proc?: ChildProcessWithoutNullStreams
  #queue: Job[] = []
  #ready?: Promise<Capabilities>
  #closed = false
  get closed() {
    return this.#closed
  }
  async #request(message: object, timeout = 7500) {
    const proc = this.#proc
    if (!proc || this.#closed || this.#queue.length >= 4) return ''
    return await new Promise<string>((resolve) => {
      const timer = setTimeout(() => this.close(), timeout)
      this.#queue.push({ resolve, timer })
      proc.stdin.write(JSON.stringify(message) + '\n')
    })
  }
  ready(): Promise<Capabilities> {
    if (this.#closed || process.platform !== 'win32') return Promise.resolve(unavailable)
    if (this.#ready) return this.#ready
    const file = fileURLToPath(new URL('./windows-speech.ps1', import.meta.url))
    const system = process.env.SystemRoot || 'C:/Windows'
    const bin = join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const proc = (this.#proc = spawn(bin, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', file], {
      windowsHide: true,
      stdio: 'pipe',
    }))
    proc.stderr.resume()
    proc.on('error', () => this.close())
    proc.stdin.on('error', () => this.close())
    proc.once('exit', () => this.close())
    createInterface({ input: proc.stdout, crlfDelay: Infinity }).on('line', (line) => {
      const job = this.#queue.shift()
      if (job) {
        clearTimeout(job.timer)
        job.resolve(line)
      }
    })
    this.#ready = this.#request(
      {
        op: 'init',
        data: base64(JSON.stringify(localGrammar)),
        controls: base64(JSON.stringify(localGrammar)),
      },
      18000,
    ).then((line) => {
      const [type, cn, en, rec] = line.split(' ')
      if (type !== 'init') return unavailable
      return { speech: cn === 'True', english: en === 'True', recognition: rec === 'True' }
    })
    return this.#ready
  }
  async synthesize(text: string, language: 'zh-CN' | 'en-US' = 'zh-CN', slow = false) {
    if (!text || typeof text !== 'string' || text.length > 160 || !['zh-CN', 'en-US'].includes(language))
      return
    const available = await this.ready()
    if (language === 'zh-CN' ? !available.speech : !available.english) return
    const line = await this.#request({ op: 'speak', data: base64(text), lang: language, slow: !!slow })
    if (!line.startsWith('pcm ')) return
    const pcm = Buffer.from(line.slice(4), 'base64')
    if (pcm.length > 320 && pcm.length <= 1200000) return pcm
    return undefined
  }
  async recognize(pcm: Buffer) {
    if (
      pcm.length < 3200 ||
      pcm.length % 2 !== 0 ||
      pcm.length > 160000 ||
      !(await this.ready()).recognition
    )
      return
    const line = await this.#request({ op: 'recognize', data: pcm.toString('base64') })
    const [type, score, data] = line.split(' ')
    if (type !== 'heard' || !data) return
    const text = Buffer.from(data, 'base64').toString('utf8')
    if (localGrammar.some((item) => item === text)) return { text, confidence: Number(score) / 100 }
    return undefined
  }
  async wake(pcm: Buffer, word: string) {
    if (
      !validWakeWord(word) ||
      pcm.length < 3200 ||
      pcm.length % 2 ||
      pcm.length > 160000 ||
      !(await this.ready()).recognition
    )
      return
    const line = await this.#request({ op: 'wake', word: base64(word), data: pcm.toString('base64') })
    if (line === 'none') return 0
    const [type, score, data] = line.split(' ')
    if (type !== 'heard' || !data || !/^(?:[0-9]{1,2}|100)$/.test(score)) return
    return Buffer.from(data, 'base64').toString('utf8') === word ? Number(score) / 100 : 0
  }
  async dictate(pcm: Buffer) {
    if (pcm.length < 3200 || pcm.length % 2 || pcm.length > 480000 || !(await this.ready()).recognition)
      return
    const result = await this.#request({ op: 'dictate', data: pcm.toString('base64') }, 17000)
    if (result === 'none') return ''
    const [type, , data] = result.split(' ')
    if (type !== 'heard' || !data) return
    const text = Buffer.from(data, 'base64').toString('utf8').trim()
    return text.length <= 480 && !/[\p{Cc}\p{Cf}]/u.test(text) ? text : ''
  }
  close() {
    this.#closed = true
    for (const job of this.#queue.splice(0)) {
      clearTimeout(job.timer)
      job.resolve('')
    }
    this.#proc?.stdin.end()
    this.#proc?.kill()
    this.#proc = undefined
  }
}
