// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { wave } from '../src/speech.ts'
import { MacSpeech, macVoices, macPcm } from '../src/mac-speech.ts'
import { createSpeechHandler } from '../src/voice-host.ts'
import { SPEECH_TAG } from '../src/voice-contract.ts'
import { pcmForTurn } from '../src/audio/typed.ts'
import { defaults, readSettings, writeSettings } from '../src/audio/settings.ts'

const list =
  'Sinji             zh_HK    # example\nMeijia             zh_TW  # 你好\nTingting (Enhanced)  zh_CN   # 中文\nDaniel     en_GB # Hello\nSamantha en_US # Hi'
test('Mac picks Mandarin and US voices by locale and never uses a random unmatched voice', () => {
  assert.deepEqual(macVoices(list), { 'zh-CN': 'Tingting (Enhanced)', 'en-US': 'Samantha' })
  assert.deepEqual(macVoices('婷婷 zh-CN # 你好'), { 'zh-CN': '婷婷' })
  assert.deepEqual(macVoices('Sinji zh_HK # 中文\nAlice it_IT # zh_CN'), {})
})
const pcm = Buffer.alloc(4800, 7)
function macWave() {
  const w = wave(pcm)
  const metadata = Buffer.from('4a554e4b0300000001020300', 'hex')
  const bytes = Buffer.concat([w.subarray(0, 12), metadata, w.subarray(12)])
  bytes.writeUInt32LE(bytes.length - 8, 4)
  return bytes
}
test('Core Audio WAV with padded metadata becomes canonical 16 kHz mono PCM and rejects malformed frames', () => {
  const sample = macWave()
  assert.deepEqual(macPcm(sample), pcm)
  assert.equal(macPcm(sample.subarray(0, 32)), undefined)
  assert.equal(macPcm(wave(pcm, 24000)), undefined)
  const stereo = wave(pcm)
  stereo.writeUInt16LE(2, 22)
  assert.equal(macPcm(stereo), undefined)
})
test('Mac synthesis through local speech endpoint uses stdin, produces a typed turn and cleans temporary output', async () => {
  const life = new AbortController()
  let spoken = '',
    args: string[] = [],
    file = ''
  const engine = new MacSpeech(async (a, input) => {
    if (a[1] === '?') return list
    spoken = input
    args = a
    file = a[a.indexOf('-o') + 1]
    await writeFile(file, macWave())
    return ''
  })
  const handler = createSpeechHandler(life.signal, () => engine)
  const post = async (payload: object) =>
    (
      await handler(
        new Request('http://localhost/api/speech', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-xiaozhi-voice': SPEECH_TAG },
          body: JSON.stringify(payload),
        }),
      )
    ).json()
  try {
    const info = await post({ op: 'info' })
    assert.ok(info.speech && info.english && !info.recognition)
    for (const language of ['zh-CN', 'en-US']) {
      const text = language === 'zh-CN' ? '你好小智' : 'Read the task report.'
      const reply = await post({ op: 'speak', language, text })
      assert.ok(reply.ok)
      assert.equal(spoken, text)
      assert.equal(args[1], language === 'zh-CN' ? 'Tingting (Enhanced)' : 'Samantha')
      assert.ok(!args.includes(text))
      assert.deepEqual(args.slice(-2), ['-f', '-'])
      assert.ok(pcmForTurn(Buffer.from(reply.data, 'base64')) instanceof Int16Array)
      assert.equal(existsSync(dirname(file)), false)
    }
  } finally {
    life.abort()
  }
  assert.equal(engine.closed, true)
})
test('missing Chinese voice gives Mac help, cancellation and synth errors leave no file', async () => {
  const life = new AbortController()
  const handler = createSpeechHandler(life.signal, () => new MacSpeech(async () => 'Karen en_AU # Hi'))
  const result = await handler(
    new Request('http://localhost/api/speech', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-xiaozhi-voice': SPEECH_TAG },
      body: JSON.stringify({ op: 'speak', language: 'zh-CN', text: '你好' }),
    }),
  )
  life.abort()
  const reply = await result.json()
  assert.equal(reply.ok, false)
  assert.match(reply.message, /Mac.*普通话/)
  assert.doesNotMatch(reply.message, /Windows/)
  let file = ''
  const engine = new MacSpeech(async (a) => {
    if (a[1] === '?') return list
    file = a[a.indexOf('-o') + 1]
    await writeFile(file, 'incomplete')
    throw Error('test failure')
  })
  assert.equal(await engine.synthesize('你好', 'zh-CN', false, AbortSignal.abort()), undefined)
  assert.equal(file, '')
  assert.equal(await engine.synthesize('你好'), undefined)
  assert.ok(file && !existsSync(dirname(file)))
  engine.close()
})
test(
  'native macOS say output is valid for a real typed turn',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const engine = new MacSpeech()
    try {
      const info = await engine.ready()
      if (!info.speech && !info.english) return t.skip('no supported system voice')
      const data = info.speech
        ? await engine.synthesize('你好小智')
        : await engine.synthesize('Hello', 'en-US')
      assert.ok(data && pcmForTurn(wave(data)) instanceof Int16Array)
    } finally {
      engine.close()
    }
  },
)
test('Sherpa default and v1 0.50 migrate to 0.35, other saved thresholds and future overrides remain intact', () => {
  const db = new Map<string, string>()
  const store = {
    getItem: (k: string) => db.get(k) ?? null,
    setItem: (k: string, v: string) => {
      db.set(k, v)
    },
  }
  for (const old of [50, 51]) {
    db.set(
      'dsh-xiaozhi-client.audio.v1',
      JSON.stringify({ ...defaults, kwsThreshold: old, voiceprintThreshold: 0.62, word: '你好小熊' }),
    )
    const value = readSettings(store)
    assert.equal(value.kwsThreshold, old === 50 ? 35 : 51)
    assert.equal(value.word, '你好小熊')
    assert.equal(value.voiceprintThreshold, 0.62)
  }
  writeSettings(store, { ...defaults, kwsThreshold: 50 })
  assert.equal(readSettings(store).kwsThreshold, 50)
})
