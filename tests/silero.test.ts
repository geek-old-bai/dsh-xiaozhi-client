// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { ReturnPath } from '../src/audio/return-path.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { VoiceGate, type VoiceSessionHooks } from '../src/audio/gate.ts'
import { defaults } from '../src/audio/settings.ts'
import type { Analysis } from '../src/audio/protocol.ts'
import { SpeechSegments, frameSize } from '../src/audio/vad.ts'
import { playbackBus } from '../src/audio/playback.ts'

const frame = (v: number) => new Int16Array(frameSize).fill(v)
const quiet: Analysis = { voice: false, early: false, keyword: false, render: false }
const early = { ...quiet, early: true }
const speech = { ...early, voice: true }
const wake = { ...quiet, keyword: true }

function observe() {
  const sent: number[] = []
  const clips: Int16Array[] = []
  const states: string[] = []
  const count = { start: 0, sustained: 0, invalid: 0, noise: 0 }
  const hooks: VoiceSessionHooks = {
    start: () => count.start++,
    noise: () => count.noise++,
    sustained: () => count.sustained++,
    stream: (data) => sent.push(data[0]),
    utterance: (data) => clips.push(data),
    wake: (value) => states.push(value),
    invalidate: () => count.invalid++,
    lost: () => assert.fail('unexpected loss'),
  }
  return { sent, clips, count, hooks, states }
}
const failCheck = async () => assert.fail('离线热词不进入旧版识别')

test('唤醒前不保留音频，唤醒后仅早期信号不能开始上行或打断。阻塞、忙碌和挂断隔离缓冲', () => {
  const { sent, clips, count, states, hooks } = observe()
  let blocked = false,
    busy = false
  const gate = new VoiceGate(
    { ...defaults },
    { ...hooks, blocked: () => blocked, busy: () => busy },
    failCheck,
  )
  try {
    const feed = (value: number, info: Analysis) => {
      const pcm = frame(value)
      gate.write(pcm, info)
      assert.ok(pcm.every((v) => v === 0))
    }
    for (let i = 0; i < 36; i++) feed(1234, speech)
    assert.equal(gate.state, 'armed')
    assert.deepEqual(sent, [])
    feed(1235, wake)
    assert.equal(count.invalid, 1)
    const pre = frame(1236)
    gate.write(pre, early)
    assert.equal(count.start, 0)
    blocked = true
    feed(1237, speech)
    feed(1238, wake)
    assert.ok(pre.every((v) => v === 0))
    assert.equal(gate.state, 'armed')
    blocked = false
    feed(1239, wake)
    const pending = frame(1240)
    gate.write(pending, early)
    busy = true
    feed(1241, speech)
    assert.ok(pending.every((v) => v === 0))
    assert.deepEqual(sent, [])
    assert.equal(gate.state, 'open')
    busy = false
    gate.write(frame(1250), early)
    gate.write(frame(1251), speech)
    assert.deepEqual(sent, [1250, 1251])
    assert.equal(count.sustained, 1)
    gate.reset()
    gate.close()
    feed(1253, wake)
    assert.deepEqual(clips, [])
    assert.deepEqual(states, ['open', 'armed', 'open', 'armed'])
    assert.equal(count.invalid, 5)
  } finally {
    gate.close()
  }
})

test('自然回到待唤醒只提示一次，重新唤醒、播报和挂断取消提示，主动重置保持安静', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { hooks } = observe()
  const cues: AbortSignal[] = []
  const gate = new VoiceGate(
    { ...defaults, awakeSeconds: 5 },
    { ...hooks, standby: (signal) => cues.push(signal) },
    failCheck,
  )
  gate.wakeNow()
  gate.reset()
  t.mock.timers.tick(5000)
  assert.equal(cues.length, 0)
  gate.wakeNow()
  gate.setEngaged(true)
  t.mock.timers.tick(9000)
  assert.equal(cues.length, 0)
  gate.setEngaged(false)
  t.mock.timers.tick(10000)
  assert.equal(cues.length, 1)
  assert.equal(cues[0].aborted, false)
  gate.wakeNow()
  assert.ok(cues[0].aborted)
  t.mock.timers.tick(5000)
  gate.setEngaged(true)
  assert.ok(cues[1].aborted)
  gate.setEngaged(false)
  gate.wakeNow()
  t.mock.timers.tick(5000)
  gate.close()
  assert.ok(cues[2].aborted)
})

test('唤醒倒计时结束重新上锁，不将过期的帧当作命令', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { hooks, count, states, sent } = observe()
  const gate = new VoiceGate({ ...defaults, awakeSeconds: 5 }, hooks, failCheck)
  try {
    gate.write(frame(1), wake)
    const old = frame(2)
    gate.write(old, early)
    t.mock.timers.tick(5000)
    assert.equal(gate.state, 'armed')
    assert.ok(old.every((v) => v === 0))
    gate.write(frame(3), speech)
    assert.deepEqual(states, ['open', 'armed'])
    assert.deepEqual(sent, [])
    assert.equal(count.invalid, 2)
  } finally {
    gate.close()
  }
})

test('核验窗口会清除待处理帧，连续遮挡不能延长原有唤醒时间', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { hooks, states, sent } = observe()
  const gate = new VoiceGate({ ...defaults, awakeSeconds: 5 }, hooks, failCheck)
  try {
    gate.write(frame(1), wake)
    t.mock.timers.tick(3000)
    const previous = frame(2)
    gate.write(previous, early)
    gate.suspendInput()
    assert.ok(previous.every((v) => v === 0))
    t.mock.timers.tick(1999)
    gate.suspendInput()
    assert.equal(gate.state, 'open')
    t.mock.timers.tick(1)
    assert.equal(gate.state, 'armed')
    assert.deepEqual(states, ['open', 'armed'])
    assert.deepEqual(sent, [])
  } finally {
    gate.close()
  }
})
test('缺少模型结果时拒绝处理并擦除音频，不降级到音量触发', () => {
  for (const state of ['armed', 'open']) {
    const { hooks, count, sent } = observe()
    const gate = new VoiceGate({ ...defaults }, hooks, failCheck)
    try {
      if (state === 'open') gate.wakeNow()
      const loud = frame(31000)
      assert.throws(() => gate.write(loud), /缺少/)
      assert.ok(loud.every((v) => v === 0))
      assert.deepEqual(sent, [])
      assert.equal(count.start, 0)
    } finally {
      gate.close()
    }
  }
})

test('Silero 预留起音，短暂停顿先缓存，确认后每帧只发一次。末尾杂音换成静音', () => {
  const { hooks, sent, count, clips } = observe()
  const segment = new SpeechSegments(hooks, { ...defaults, endMs: 200 })
  const data = Array.from({ length: 95 }, (_, i) => frame(i + 1))
  for (let i = 0; i < 80; i++) segment.write(data[i], i < 73 ? quiet : early)
  assert.deepEqual(sent, [])
  assert.equal(count.start, 0)
  segment.write(data[80], speech)
  assert.equal(count.start, 1)
  assert.equal(count.sustained, 1)
  assert.deepEqual(
    sent,
    Array.from({ length: 25 }, (_, i) => 57 + i),
  )
  for (let i = 81; i < 84; i++) segment.write(data[i], quiet)
  assert.equal(sent.length, 25)
  segment.write(data[84], speech)
  assert.deepEqual(sent.slice(-4), [82, 83, 84, 85])
  for (let i = 85; i < 95; i++) segment.write(data[i], quiet)
  assert.equal(sent.length, 39)
  assert.deepEqual(sent.slice(-10), Array(10).fill(0))
  assert.equal(clips.length, 1)
  assert.equal(clips[0].length, sent.length * frameSize)
  assert.ok(clips[0].every((v, i) => v === sent[Math.floor(i / frameSize)]))
  assert.ok(data.every((a) => a.every((v) => v === 0)))
  assert.equal(segment.speaking, false)
})

test('参考信号来自小智自己的播报总线。只在播报中压低音量，结束后恢复，不更改系统音量', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const [duck, voiceprint, enabled] of [
    [true, 'off', true],
    [false, 'off', false],
    [true, 'owner', false],
  ] as const) {
    const calls: number[][] = []
    const destination = {}
    let disconnected = false
    const bus = {
      connect: (where: unknown) => assert.equal(where, destination),
      disconnect: () => {
        disconnected = true
      },
      gain: {
        cancelAndHoldAtTime: () => {},
        linearRampToValueAtTime: (gain: number, at: number) => calls.push([gain, at]),
      },
    }
    const context = { currentTime: 1, state: 'running', destination, createGain: () => bus }
    const player = playbackBus(context as unknown as AudioContext, { duck, voiceprint })
    assert.equal(player.bus, bus)
    player.update(early)
    player.update({ ...quiet, render: true })
    assert.deepEqual(calls, [])
    player.update(early)
    player.update(speech)
    t.mock.timers.tick(500)
    assert.deepEqual(calls, enabled ? [[0.1, 1.04]] : [])
    context.currentTime = 1.5
    t.mock.timers.tick(25)
    assert.deepEqual(
      calls,
      enabled
        ? [
            [0.1, 1.04],
            [1, 1.66],
          ]
        : [],
    )
    player.close()
    assert.equal(disconnected, true)
  }
})

test('耳机低回授需要持续证据，检测到延迟回声或重置后立即恢复完整参考', () => {
  let n = 213
  const sound = () =>
    Float32Array.from({ length: 320 }, () => {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0
      return (n / 4294967296 - 0.5) * 0.2
    })
  for (const lag of [0, 2, 6, 11, 20, 35]) {
    const path = new ReturnPath()
    const played = Array.from({ length: 64 }, sound)
    const quiet = new Float32Array(320)
    for (let i = 0; i < 48; i++) {
      const ref = played[i].slice()
      const before = i < lag ? quiet : played[i - lag].map((v) => v * 0.4)
      const input = before.slice()
      path.reference(input, ref)
      assert.deepEqual(input, before, '不改写麦克风')
      if (i < 11 || i >= lag) assert.deepEqual(ref, played[i])
    }
    path.clear()
    const r = sound()
    const active = r.slice()
    path.reference(quiet, active)
    assert.deepEqual(active, r)
  }
  const isolated = new ReturnPath()
  const ref = sound()
  for (let i = 0; i < 28; i++) isolated.reference(new Float32Array(320), sound())
  const effective = ref.slice()
  isolated.reference(new Float32Array(320), effective)
  assert.ok(effective.every((v, i) => Math.abs(v - ref[i] * 0.035) < 1e-7))
  isolated.clear()
  const restored = ref.slice()
  isolated.reference(new Float32Array(320), restored)
  assert.deepEqual(restored, ref)
})
