// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import {
  verifyMs,
  displayMs,
  CHECK_BINDING,
  GET_CODE,
  type ActivationReply,
} from '../src/activation-contract.ts'
import { createOtaClient } from '../src/ota-client.ts'
import { controller } from '../src/ui/controller.ts'
import type { XiaozhiService } from '../src/service.ts'
import { defaults } from '../src/audio/settings.ts'

const issued = { state: 'code', code: '000123' } as const
function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000000 })
  const lifetime = new AbortController()
  const calls: { action: string; signal: AbortSignal }[] = []
  const queue: (ActivationReply | Promise<ActivationReply>)[] = []
  const ota = createOtaClient(lifetime.signal, async (path, options) => {
    calls.push({ action: path.split('/').at(-1)!, signal: options.signal! })
    assert.equal(options.body, undefined)
    return Response.json(await queue.shift())
  })
  const panel = controller(
    { defaults, readSettings: () => defaults, ota } as unknown as XiaozhiService,
    lifetime.signal,
  )
  t.after(() => lifetime.abort())
  const advance = async (ms = verifyMs) => {
    t.mock.timers.tick(ms)
    await flush()
  }
  return { queue, panel, calls, lifetime, advance }
}

test('only a code starts polling, repeated code means pending and confirmation clears it', async (t) => {
  const { queue, panel, calls, advance } = setup(t)
  queue.push({ state: 'pending' }, issued, issued, { state: 'pending' }, { state: 'bound' })
  await panel.verify()
  await advance(10000)
  assert.equal(calls.length, 1)
  await panel.getCode()
  await advance(verifyMs - 1)
  assert.equal(calls.length, 2)
  await advance(1)
  assert.equal(panel.snapshot().binding, 'pending')
  assert.equal(panel.snapshot().code, issued.code)
  await advance()
  await advance()
  assert.equal(panel.snapshot().binding, 'bound')
  assert.equal(panel.snapshot().code, '')
  await advance(displayMs)
  assert.deepEqual(
    calls.map((c) => c.action),
    [CHECK_BINDING, GET_CODE, CHECK_BINDING, CHECK_BINDING, CHECK_BINDING],
  )
})

test('never overlap checks, including manual verification; schedule from response time', async (t) => {
  const { queue, panel, calls, advance } = setup(t)
  let resolveCheck!: (r: ActivationReply) => void
  const pending = new Promise<ActivationReply>((r) => {
    resolveCheck = r
  })
  queue.push(issued, pending, { state: 'bound' })
  await panel.getCode()
  await advance()
  await advance(12000)
  await panel.verify()
  assert.equal(calls.length, 2)
  resolveCheck({ state: 'pending' })
  await flush()
  await advance(verifyMs - 1)
  assert.equal(calls.length, 2)
  await advance(1)
  assert.equal(panel.snapshot().binding, 'bound')
})

test('temporary failure and rate limit back off, then normal polling resumes', async (t) => {
  const { queue, panel, calls, advance } = setup(t)
  queue.push(
    issued,
    { state: 'failed', reason: 'offline' },
    { state: 'failed', reason: 'rate' },
    { state: 'pending' },
    { state: 'bound' },
  )
  await panel.getCode()
  await advance()
  assert.equal(panel.snapshot().code, issued.code)
  await advance(5999)
  assert.equal(calls.length, 2)
  await advance(1)
  await advance(29999)
  assert.equal(calls.length, 3)
  await advance(1)
  await advance()
  assert.equal(panel.snapshot().binding, 'bound')
})

for (const stop of ['cancel', 'expiry', 'unload'] as const) {
  test('in-flight check aborted and late replies ignored on ' + stop, async (t) => {
    const { queue, panel, calls, advance, lifetime } = setup(t)
    let finish!: (v: ActivationReply) => void
    queue.push(
      issued,
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    await panel.getCode()
    await advance()
    if (stop === 'cancel') panel.cancelBinding()
    if (stop === 'unload') lifetime.abort()
    if (stop === 'expiry') await advance(displayMs - verifyMs)
    assert.equal(calls[1].signal.aborted, true)
    finish({ state: 'bound' })
    await flush()
    await advance(displayMs)
    assert.equal(panel.snapshot().code, '')
    assert.equal(panel.snapshot().binding, 'unknown')
    assert.equal(calls.length, 2)
  })
}

for (const response of [
  { state: 'no-code' },
  { state: 'refresh-needed' },
  { state: 'not-required' },
  { state: 'failed', reason: 'identity' },
  { state: 'code', code: '654321' },
] as const) {
  test('stop checking and discard stale code on ' + response.state, async (t) => {
    const { queue, panel, calls, advance } = setup(t)
    queue.push(issued, response)
    await panel.getCode()
    await advance()
    assert.equal(panel.snapshot().code, '')
    await advance(60000)
    assert.equal(calls.length, 2)
  })
}
