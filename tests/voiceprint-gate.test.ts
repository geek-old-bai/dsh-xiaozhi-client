// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { retryCause, retryPrompts, voiceRetry } from '../src/audio/voiceprint-feedback.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import type { VoiceSessionHooks } from '../src/audio/gate.ts'
import { createOwnerGate } from '../src/audio/voiceprint-gate.ts'
import { normalizeEmbedding, type VoiceprintOwner } from '../src/audio/voiceprint.ts'

const unit = (values: number[]) => normalizeEmbedding(Float32Array.from(values))
const owner: VoiceprintOwner = {
  id: 'owner',
  name: '我',
  embeddings: [unit([1, 0, 0, 0])],
  updatedAt: 1,
}

function harness() {
  const events: string[] = []
  const scores: (number | undefined)[] = []
  const hooks: VoiceSessionHooks = {
    start: () => events.push('start'),
    noise: () => events.push('noise'),
    sustained: () => events.push('sustained'),
    stream: (pcm) => events.push('stream:' + pcm[0]),
    utterance: (clip) => {
      events.push('utterance:' + clip[0])
      clip.fill(0)
    },
    filtered: (score) => {
      events.push('filtered')
      scores.push(score)
    },
    lost: () => events.push('lost'),
  }
  return { events, scores, hooks }
}

test('owner utterance is held until verified, then replayed in order', async () => {
  const { events, hooks } = harness()
  let release: (value: Float32Array) => void = () => {}
  const pending = new Promise<Float32Array>((resolve) => (release = resolve))
  const gate = createOwnerGate(hooks, () => () => pending, owner, 0.55)
  const f1 = new Int16Array(320).fill(1)
  const f2 = new Int16Array(320).fill(2)
  const clip = new Int16Array(16000).fill(5)
  gate.hooks.start?.()
  gate.hooks.stream?.(f1)
  gate.hooks.stream?.(f2)
  gate.hooks.sustained?.()
  assert.deepEqual(events, [], 'nothing may reach the consumer before verification')
  gate.hooks.utterance(clip)
  assert.deepEqual(events, [], 'verification is asynchronous')
  release(unit([1, 0, 0, 0]))
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(events, ['start', 'stream:1', 'stream:2', 'sustained', 'utterance:5'])
})

test('another speaker is dropped: no turn, no stream, no utterance, buffered audio zeroed', async () => {
  const { events, hooks } = harness()
  let release: (value: Float32Array) => void = () => {}
  const pending = new Promise<Float32Array>((resolve) => (release = resolve))
  const gate = createOwnerGate(hooks, () => () => pending, owner, 0.55)
  const f1 = new Int16Array(320).fill(1)
  const clip = new Int16Array(16000).fill(7)
  gate.hooks.start?.()
  gate.hooks.stream?.(f1)
  gate.hooks.utterance(clip)
  release(unit([0, 0, 1, 0]))
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(events, ['filtered'])
  assert.ok(clip.every((v) => v === 0))
})

test('short utterances need a stricter threshold instead of being dropped outright', async () => {
  const probe = async () => unit([0.6, 0.8, 0, 0])
  // long clip: score 0.6 >= 0.55 -> accepted
  const long = harness()
  const gate = createOwnerGate(long.hooks, () => probe, owner, 0.55)
  const clip = new Int16Array(16000).fill(3)
  gate.hooks.start?.()
  gate.hooks.utterance(clip)
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(long.events, ['start', 'utterance:3'])
  // short clip (< 0.8s): needs 0.65 -> rejected, with the computed score
  const short = harness()
  const gateShort = createOwnerGate(short.hooks, () => probe, owner, 0.55)
  const clip2 = new Int16Array(8000).fill(3)
  gateShort.hooks.utterance(clip2)
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(short.events, ['filtered'])
  assert.ok(Math.abs(short.scores[0]! - 0.6) < 1e-4)
  // a very close short clip still passes
  const strong = harness()
  const gateStrong = createOwnerGate(strong.hooks, () => async () => unit([1, 0, 0, 0]), owner, 0.55)
  const clip3 = new Int16Array(8000).fill(4)
  gateStrong.hooks.utterance(clip3)
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(strong.events, ['start', 'utterance:4'])
})

test('missing embedder or embed failure fails closed', async () => {
  const { events, hooks } = harness()
  const noEngine = createOwnerGate(hooks, () => undefined, owner, 0.55)
  const clip1 = new Int16Array(16000).fill(3)
  noEngine.hooks.utterance(clip1)
  assert.deepEqual(events, ['filtered'])
  const failing = createOwnerGate(hooks, () => () => Promise.reject(new Error('boom')), owner, 0.55)
  const clip2 = new Int16Array(16000).fill(3)
  failing.hooks.utterance(clip2)
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(events, ['filtered', 'filtered'])
  assert.ok(clip1.every((v) => v === 0) && clip2.every((v) => v === 0))
})

test('a cancelled session never replays held audio, and clear zeroes pending frames', async () => {
  const { events, hooks } = harness()
  let release: (value: Float32Array) => void = () => {}
  const pending = new Promise<Float32Array>((resolve) => (release = resolve))
  let cancelled = false
  const gate = createOwnerGate(
    hooks,
    () => () => pending,
    owner,
    0.55,
    () => cancelled,
  )
  const f1 = new Int16Array(320).fill(4)
  const clip = new Int16Array(16000).fill(6)
  gate.hooks.start?.()
  gate.hooks.stream?.(f1)
  gate.hooks.utterance(clip)
  cancelled = true
  release(unit([1, 0, 0, 0]))
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(events, ['filtered'])
  assert.ok(clip.every((v) => v === 0))

  const gate2 = createOwnerGate(hooks, () => undefined, owner, 0.55)
  const f2 = new Int16Array(320).fill(9)
  gate2.hooks.start?.()
  gate2.hooks.stream?.(f2)
  gate2.clear()
  // The held copy is zeroed internally; the consumer must never have seen it.
  assert.deepEqual(events, ['filtered'])
})

test('低匹配度不等于声音小，只对实际偏轻的声音提示稍微大声。短句、模型异常分别说明', () => {
  const quiet = new Int16Array(18000).fill(470),
    normal = new Int16Array(18000).fill(1500)
  assert.equal(retryCause(quiet, 0.22), 'soft')
  assert.equal(retryCause(normal, 0.22), 'unclear')
  assert.equal(retryCause(normal.subarray(0, 5300), 0.22), 'short')
  assert.equal(retryCause(quiet, undefined), 'engine')
  const padded = new Int16Array(48000)
  padded.set(normal.slice(0, 1700), 14000)
  assert.equal(retryCause(padded, 0.22), 'unclear')
  assert.equal(voiceRetry('soft'), '我刚才没听清。可以稍微大声一点，再说一遍吗？')
  for (const cause of ['unclear', 'short', 'engine'] as const)
    assert.doesNotMatch(voiceRetry(cause), /声纹|门槛|阈值|没通过|大声|其他人|失败|分数|身份/)
})
test('连续未通过只提示两次，静一会儿或本人重说后再重新计数，模型异常只显示文字', () => {
  let clock = 0
  const prompts = retryPrompts(() => clock)
  assert.equal(prompts.next('soft')?.speak, true)
  clock = 1200
  assert.equal(prompts.next('soft'), undefined)
  clock = 4100
  assert.equal(prompts.next('unclear')?.speak, false)
  clock = 11000
  assert.deepEqual(prompts.next('unclear'), {
    text: '别着急，我在听。也可以点一点，或者打字告诉我。',
    speak: true,
  })
  clock = 26000
  assert.equal(prompts.next('unclear')?.speak, false)
  prompts.accepted()
  clock = 30000
  assert.deepEqual(prompts.next('soft'), { speak: true, text: voiceRetry('soft') })
  clock = 45000
  assert.equal(prompts.next('engine')?.speak, false)
  clock = 92000
  assert.deepEqual(prompts.next('unclear'), { speak: true, text: voiceRetry('unclear') })
})
test('VAD 短噪声、不完整帧和隐私边界以前的迟到声纹不能透传音频、打断播报或触发重说', async () => {
  const { events, hooks } = harness()
  let resolve!: (f: Float32Array) => void
  const gate = createOwnerGate(
    hooks,
    () => () =>
      new Promise((ok) => {
        resolve = ok
      }),
    owner,
    0.5,
  )
  gate.hooks.stream?.(new Int16Array([7]))
  gate.hooks.sustained?.()
  gate.hooks.start()
  gate.hooks.noise()
  assert.deepEqual(events, [])
  const pcm = new Int16Array(23000).fill(2600)
  gate.hooks.start()
  gate.hooks.stream?.(pcm.slice(0, 320))
  gate.hooks.utterance(pcm)
  gate.hooks.invalidate?.()
  assert.ok(pcm.every((v) => v === 0))
  resolve(unit([1, 0, 0, 0]))
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(events, [])
})
test('不通过时先清零缓冲再给提示，下一次通过时只回放新语音', async () => {
  const { events, hooks } = harness()
  let valid = false
  const clip = new Int16Array(16000).fill(490)
  const gate = createOwnerGate(
    { ...hooks, filtered: (_score, cause) => events.push(String(cause) + ' ' + clip[0]) },
    () => async () => unit(valid ? [1, 0, 0, 0] : [0, 1, 0, 0]),
    owner,
    0.55,
  )
  gate.hooks.start()
  gate.hooks.stream?.(clip.subarray(0, 320))
  gate.hooks.utterance(clip)
  await Promise.resolve()
  valid = true
  const retry = new Int16Array(16000).fill(1100)
  gate.hooks.start()
  gate.hooks.stream?.(retry.subarray(0, 320))
  gate.hooks.utterance(retry)
  await Promise.resolve()
  assert.deepEqual(events, ['soft 0', 'start', 'stream:1100', 'utterance:1100'])
})
