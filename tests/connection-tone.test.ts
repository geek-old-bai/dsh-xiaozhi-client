// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test from 'node:test'
import assert from 'node:assert/strict'
import { VoiceGate } from '../src/audio/gate.ts'
import { connectionSamples, playConnectionTone } from '../src/audio/connection-tone.ts'
import { defaults, validSettings, readSettings } from '../src/audio/settings.ts'
import type { Playback } from '../src/audio/playback.ts'

test('接通提示音短促轻柔，前后静音，两个音都能被听见', () => {
  for (const rate of [16000, 44100, 48000]) {
    const pcm = connectionSamples(rate)
    assert.equal(pcm.length, Math.round(rate * 0.224))
    assert.equal(pcm[0], 0)
    assert.ok(Math.abs(pcm[pcm.length - 1]) < 1e-6)
    assert.ok(pcm.every((n) => Number.isFinite(n) && Math.abs(n) < 0.09))
    for (const t of [0, 0.09])
      assert.ok(
        pcm.slice(Math.round(rate * t), Math.round(rate * (t + 0.045))).some((n) => Math.abs(n) > 0.045),
      )
  }
})
test('接通与唤醒开关独立，迁移保留已有语音设置，不用错误配置悄悄开麦', () => {
  const { connectChime: old, ...prior } = defaults
  assert.equal(old, true)
  const store = {
    getItem: () => JSON.stringify({ ...prior, wake: 'off', wakeChime: false, voiceprint: 'owner' }),
  }
  const now = readSettings(store)
  assert.equal(now.connectChime, true)
  assert.equal(now.wake, 'off')
  assert.equal(now.wakeChime, false)
  assert.equal(now.voiceprint, 'owner')
  assert.equal(validSettings({ ...now, connectChime: false }), true)
  assert.equal(validSettings({ ...now, connectChime: 1 }), false)
  assert.throws(() => readSettings({ getItem: () => JSON.stringify({ ...now, connectChime: 'off' }) }))
})
test('同一音轨仅在首次接通时使用回声参考，不会触发收音、唤醒或其他连线', () => {
  let starts = 0,
    disconnected = 0
  const bus = {}
  const output = {
    bus,
    context: {
      state: 'running',
      sampleRate: 16000,
      createBuffer: (c: number, n: number, r: number) => ({
        copyToChannel(samples: Float32Array, i: number) {
          assert.equal(c, 1)
          assert.equal(n, 3584)
          assert.equal(r, 16000)
          assert.equal(samples.length, n)
          assert.equal(i, 0)
        },
      }),
      createBufferSource: () => ({
        onended: undefined as undefined | (() => void),
        connect(x: unknown) {
          assert.equal(x, bus)
        },
        start() {
          starts++
          this.onended?.()
        },
        disconnect() {
          disconnected++
        },
      }),
    },
  } as unknown as Playback
  function gate(permit = true) {
    const unexpected = () => assert.fail('播放本机音效不应该打开其他通道')
    const g = new VoiceGate(
      { ...defaults, connectChime: permit },
      {
        start: unexpected,
        noise: unexpected,
        utterance: unexpected,
        lost: unexpected,
        wake: unexpected,
        stream: unexpected,
      },
      async () => unexpected(),
    )
    g.playback = output
    return g
  }
  const active = gate()
  assert.equal(active.connected(), true)
  assert.equal(active.state, 'armed')
  assert.equal(active.connected(), false)
  active.reset()
  assert.equal(active.connected(), false)
  active.close()
  const muted = gate()
  assert.equal(muted.connected(false), false)
  assert.equal(muted.connected(true), false)
  muted.close()
  const disabled = gate(false)
  assert.equal(disabled.connected(), false)
  disabled.close()
  const cancelled = gate()
  cancelled.close()
  assert.equal(cancelled.connected(), false)
  assert.equal(starts, 1)
  assert.equal(disconnected, 1)
  const next = gate()
  assert.ok(next.connected())
  assert.equal(starts, 2)
  next.close()
  assert.equal(playConnectionTone(undefined), false)
  assert.equal(playConnectionTone({ context: { state: 'running' } } as Playback), false)
  assert.equal(playConnectionTone({ context: { state: 'closed' } } as Playback), false)
})
