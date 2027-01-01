// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { VoiceGate, type WakeCheck, type WakeState } from '../src/audio/gate.ts'
import { createWebRtcVad } from '../src/audio/webrtc.ts'
import { frameSize, SpeechSegments } from '../src/audio/vad.ts'
import { PhraseTemplate } from '../src/audio/template.ts'
import {
  defaults,
  validSettings,
  writeSettings,
  readSettings,
  appliedAudio,
  storageKey,
  AudioSetupError,
  constraints,
} from '../src/audio/settings.ts'

test('前端配置白名单和存储失效时拒绝开麦，不静默绕过唤醒', () => {
  const db = new Map<string, string>()
  const store = {
    getItem: (name: string) => db.get(name) ?? null,
    setItem: (name: string, value: string) => db.set(name, value),
  }
  const first = readSettings(store)
  assert.equal(first.wake, 'sherpa')
  assert.equal(first.echo, 'aec3')
  assert.equal(first.vad, 'silero')
  assert.equal(first.profile, 'strict')
  assert.equal(first.duck, true)
  assert.equal(first.kwsThreshold / 100, 0.35)
  first.wake = 'template'
  first.word = '你好小松鼠'
  writeSettings(store, first)
  assert.deepEqual(readSettings(store), first)
  assert.equal(db.size, 1)
  assert.equal(storageKey, 'dsh-xiaozhi-client.audio.v2')
  assert.equal(defaults.wake, 'sherpa')
  for (const changes of [
    { wake: 'custom' },
    { word: '开门' },
    { word: '秘密123' },
    { word: '一二三四五六七八九' },
    { vad: 'external' },
    { profile: 'unknown' },
    { duck: 1 },
    { kwsThreshold: 14 },
    { kwsThreshold: 86 },
    { kwsThreshold: 0.5 },
    { mode: 4 },
    { mode: 1.2 },
    { sensitivity: 101 },
    { onsetMs: 77 },
    { endMs: 60 },
    { endMs: 1220 },
    { echo: 'true' },
    { autoGainControl: 0 },
    { noiseSuppression: 'true' },
    { streaming: 'yes' },
    { localVoice: 'server' },
    { threshold: 30 },
    { threshold: 99 },
    { awakeSeconds: 61 },
    { model: 'https://example.invalid/model' },
    { samples: [] },
  ]) {
    const value = { ...first, ...changes }
    assert.equal(validSettings(value), false)
    assert.throws(() => writeSettings(store, value as typeof first), AudioSetupError)
    db.set(storageKey, JSON.stringify(value))
    assert.throws(() => readSettings(store), AudioSetupError)
  }
  for (const bad of ['', '[1]', 'null', '{', ' '.repeat(2048)]) {
    db.set(storageKey, bad)
    assert.throws(() => readSettings(store), AudioSetupError)
  }
  assert.throws(
    () =>
      writeSettings(
        {
          ...store,
          setItem() {
            throw Error()
          },
        },
        first,
      ),
    AudioSetupError,
  )
})

test('AEC 严格模式只接受启用状态，拒绝未报告和仅远端处理的音轨', () => {
  const strict = { ...defaults, echo: 'require' as const, noiseSuppression: false, autoGainControl: false }
  assert.deepEqual(constraints(strict), {
    channelCount: 1,
    echoCancellation: { exact: true },
    noiseSuppression: false,
    autoGainControl: false,
  })
  for (const echoCancellation of [undefined, false, 'remote-only', 'false', 'unknown'])
    assert.throws(() => appliedAudio(strict, { echoCancellation } as MediaTrackSettings), AudioSetupError)
  for (const echoCancellation of [true, 'all'])
    assert.equal(
      appliedAudio(strict, { echoCancellation } as MediaTrackSettings).echoCancellation,
      echoCancellation,
    )
  assert.equal(constraints({ ...defaults, echo: 'off' }).echoCancellation, false)
  assert.equal(appliedAudio({ ...defaults }, {}).echoCancellation, undefined)
})

function sample(n = 16000) {
  return Int16Array.from({ length: n }, (_, i) =>
    Math.round((4900 + 3300 * Math.sin(i / 365)) * Math.sin(i * 0.12 + 0.000008 * i * i)),
  )
}

test('本地 WebRTC WASM 四档均真实执行，静音、信号、复位、无效帧和重复释放', async () => {
  const bytes = readFileSync(new URL(import.meta.resolve('@echogarden/fvad-wasm/fvad.wasm')))
  const wasm = await WebAssembly.compile(new Uint8Array(bytes))
  const signal = sample()
  for (const mode of [0, 1, 2, 3]) {
    const model = await createWebRtcVad(mode, wasm)
    assert.equal(model.detect(new Int16Array(frameSize)), false)
    assert.throws(() => model.detect(new Int16Array(frameSize - 1)))
    const found = Array.from({ length: 50 }, (_, i) =>
      model.detect(signal.subarray(i * frameSize, (i + 1) * frameSize)),
    )
    assert.ok(found.some(Boolean))
    model.reset()
    assert.equal(model.detect(new Int16Array(frameSize)), false)
    model.close()
    model.close()
    assert.throws(() => model.detect(new Int16Array(frameSize)))
  }
  for (const mode of [-1, 1.2, 4, NaN]) await assert.rejects(createWebRtcVad(mode, wasm), AudioSetupError)
})

test('短语重录是一份独立草稿，取消保留上次录入，保存后清空草稿', () => {
  const previous = new PhraseTemplate(),
    draft = new PhraseTemplate()
  previous.learn('你好小智', sample())
  draft.learn('你好小明', sample())
  draft.clear()
  assert.throws(() => previous.adopt(draft), AudioSetupError)
  assert.equal(previous.word, '你好小智')
  draft.learn('你好小助手', sample())
  previous.adopt(draft)
  assert.equal(previous.word, '你好小助手')
  assert.equal(draft.word, '')
  draft.clear()
  assert.ok(previous.match('你好小助手', sample()) > 0.99)
  previous.clear()
})
test('模板限制长度、静音和错词，清除后不能匹配，输入 PCM 不作为模型留存', () => {
  const model = new PhraseTemplate()
  const { word } = defaults
  for (const n of [0, 4000, 16000, 80001])
    assert.throws(() => model.learn(word, new Int16Array(n)), AudioSetupError)
  const pcm = sample()
  model.learn(word, pcm)
  pcm.fill(0)
  assert.ok(model.match(word, sample()) > 0.999)
  assert.equal(model.match(word, sample(6000)), 0)
  assert.equal(model.match(word, pcm), 0)
  assert.throws(() => model.match('你好小明', sample()), AudioSetupError)
  assert.throws(() => model.learn('你好小明', pcm), AudioSetupError)
  assert.equal(model.word, word)
  model.clear()
  assert.equal(model.word, '')
  assert.throws(() => model.match(word, sample()), AudioSetupError)
})

function feed(gate: Pick<VoiceGate, 'write'>, n: number, value: number) {
  const frames = Array.from({ length: n }, () => new Int16Array(frameSize).fill(value))
  for (const pcm of frames) gate.write(pcm)
  return frames
}
function phrase(gate: VoiceGate, value: number) {
  feed(gate, 18, value)
  feed(gate, 27, 0)
}
function fixture(check: WakeCheck) {
  const states: WakeState[] = [],
    uplink: number[] = [],
    clips: Int16Array[] = [],
    fail: string[] = []
  const flags = { blocked: false, busy: false, starts: 0 }
  const gate = new VoiceGate(
    { ...defaults, vad: 'adaptive', wake: 'windows', awakeSeconds: 5 },
    {
      start() {
        flags.starts++
      },
      noise() {},
      stream: (pcm) => uplink.push(pcm[0]),
      utterance: (clip) => clips.push(clip),
      wake: (value) => states.push(value),
      lost: (reason) => fail.push(String(reason)),
      blocked: () => flags.blocked,
      busy: () => flags.busy,
    },
    check,
  )
  return { gate, states, uplink, clips, flags, fail }
}
const settle = () => new Promise<void>((r) => queueMicrotask(r))

test('唤醒段、等待检测期间的音频和未达到阈值的语音均不通过流式或整段回调', async (t) => {
  let score = 0.81
  const checked: Int16Array[] = []
  const { gate, states, uplink, clips, flags } = fixture(async (pcm) => {
    checked.push(pcm)
    return score
  })
  t.after(() => gate.close())
  phrase(gate, 1100)
  await settle()
  assert.equal(gate.state, 'armed')
  score = 0.82
  phrase(gate, 2200)
  const dropped = feed(gate, 12, 3100)
  await settle()
  assert.equal(gate.state, 'open')
  assert.deepEqual(states, ['checking', 'armed', 'checking', 'open'])
  assert.equal(checked.length, 2)
  assert.ok([...checked, ...dropped].every((f) => f.every((s) => s === 0)))
  assert.equal(flags.starts, 0)
  assert.equal(uplink.length + clips.length, 0)
  flags.busy = true
  phrase(gate, 4400)
  flags.busy = false
  phrase(gate, 5200)
  assert.equal(flags.starts, 1)
  assert.ok(uplink.includes(5200))
  assert.ok(uplink.every((v) => v === 5200 || v === 0))
  assert.equal(clips.length, 1)
  assert.ok(clips[0].every((v) => v === 5200 || v === 0))
})

test('待唤醒裁掉超长语音，隐私边界清空预录、撤销在途匹配，关闭后迟到结果无效', async () => {
  for (const operation of ['reset', 'blocked', 'close']) {
    let resolve!: (score: number) => void
    const pending = new Promise<number>((done) => {
      resolve = done
    })
    let signal: AbortSignal | undefined
    let clip: Int16Array | undefined
    const { gate, flags, uplink, fail, states } = fixture((pcm, s) => {
      clip = pcm
      signal = s
      return pending
    })
    feed(gate, 220, 3300)
    assert.equal(states.length, 0)
    const pre = feed(gate, 4, 5500)
    gate.reset()
    assert.ok(pre.every((f) => f.every((v) => v === 0)))
    phrase(gate, 4100)
    assert.equal(gate.state, 'checking')
    if (operation === 'close') gate.close()
    else if (operation === 'reset') gate.reset()
    else {
      flags.blocked = true
      feed(gate, 2, 3100)
      flags.blocked = false
    }
    assert.ok(signal?.aborted)
    assert.ok(clip?.every((x) => x === 0))
    resolve(0.99)
    await settle()
    assert.ok(!states.includes('open'))
    assert.equal(uplink.length + fail.length, 0)
    gate.close()
    assert.ok(feed(gate, 1, 1000)[0].every((v) => v === 0))
  }
})

test('唤醒超时后重新上锁，语音进行中不截断，私有对话框强制重新唤醒', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { gate, uplink, flags } = fixture(async () => 1)
  t.after(() => gate.close())
  phrase(gate, 2200)
  await settle()
  t.mock.timers.tick(4999)
  assert.equal(gate.state, 'open')
  feed(gate, 10, 2500)
  t.mock.timers.tick(5001)
  assert.equal(gate.state, 'open')
  feed(gate, 18, 0)
  t.mock.timers.tick(5000)
  assert.equal(gate.state, 'armed')
  phrase(gate, 3200)
  await settle()
  assert.equal(gate.state, 'open')
  flags.blocked = true
  const pre = feed(gate, 12, 4400)
  assert.ok(pre.every((f) => f.every((v) => v === 0)))
  assert.equal(gate.state, 'armed')
  assert.ok(uplink.every((v) => v === 2500 || v === 0))
})

test('异常唤醒分数和引擎错误立即停止，后续音频被丢弃', async () => {
  for (const score of [NaN, -1, 1.01, Infinity, undefined]) {
    const { gate, fail, states, uplink } = fixture(async () => {
      if (score === undefined) throw Error('未启动')
      return score
    })
    phrase(gate, 1600)
    await settle()
    assert.equal(fail.length, 1)
    assert.ok(!states.includes('open'))
    assert.ok(feed(gate, 20, 1900).every((f) => f.every((v) => v === 0)))
    assert.equal(uplink.length, 0)
  }
})

test('设定起音和结束停顿会改变分段，禁止响应仅有模型判定但无音量的帧', () => {
  let speech = false,
    starts = 0,
    ends = 0
  const vad = new SpeechSegments(
    {
      start() {
        starts++
      },
      noise() {},
      utterance() {
        ends++
      },
    },
    { ...defaults, vad: 'webrtc', onsetMs: 200, endMs: 400 },
    {
      detect() {
        return speech
      },
      reset() {},
      close() {},
    },
  )
  feed(vad, 14, 2300)
  speech = true
  feed(vad, 14, 0)
  feed(vad, 9, 2000)
  assert.equal(starts, 0)
  feed(vad, 2, 2000)
  assert.equal(starts, 1)
  feed(vad, 19, 0)
  assert.equal(ends, 0)
  feed(vad, 1, 0)
  assert.equal(ends, 1)
})
