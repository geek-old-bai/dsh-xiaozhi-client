// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { OfficialCall, type CallPhase } from '../src/device/live-call.ts'
import type { VoiceGate, VoiceSessionHooks } from '../src/audio/gate.ts'

async function connected(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100000 })
  const mock = (key: string, value: unknown) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const window = { AudioEncoder: true, AudioDecoder: true, AudioWorkletNode: true }
  Object.assign(window, { top: window })
  mock('window', window)
  mock('location', new URL('dsh-app://app/'))
  const ops: string[] = [],
    phases: CallPhase[] = []
  let respond!: (response: Response) => void,
    live = true,
    reject = false,
    opens = 0
  let hooks!: VoiceSessionHooks
  mock('fetch', async (_: string, request: RequestInit) => {
    const { op } = JSON.parse(String(request.body))
    if (op === 'next')
      return new Promise<Response>((resolve) => {
        respond = resolve
      })
    ops.push(op)
    if (op === 'connect')
      return Response.json({
        ok: !reject,
        status: {
          type: 'state',
          phase: 'ready',
          message: 'OK',
          format: { sampleRate: 24000, frameMs: 60 },
        },
      })
    return Response.json({ ok: true })
  })
  const call = new OfficialCall(
    async (_, h) => {
      opens++
      hooks = h
      return { setEngaged() {}, reset() {}, connected() {} } as unknown as VoiceGate
    },
    {
      live: () => live,
      state: (p) => phases.push(p),
      begin() {},
      caption() {},
      ended() {},
    },
  )
  t.after(() => call.close())
  await call.start()
  assert.equal(phases.at(-1), 'ready')
  const event = async (e: object) => {
    respond(Response.json({ ok: true, events: [{ turn: 0, event: e }] }))
    await flush()
  }
  const drop = () => event({ type: 'state', phase: 'error', message: 'lost', failure: 'socket' })
  return {
    call,
    ops,
    phases,
    event,
    drop,
    hooks,
    opens: () => opens,
    leave: () => {
      live = false
    },
    reject: () => {
      reject = true
    },
  }
}

test('当前任务超过九十秒仍保持通话，完成后才开始完整九十秒，重复状态通知不续期', async (t) => {
  const { call } = await connected(t)
  t.mock.timers.tick(81000)
  call.taskRunning(true)
  t.mock.timers.tick(360000)
  assert.equal(call.closed, false)
  call.taskRunning(false)
  t.mock.timers.tick(89999)
  call.taskRunning(false)
  assert.equal(call.closed, false)
  t.mock.timers.tick(1)
  assert.equal(call.closed, true)
})
test('重连期间停止收音，保留原音轨，不重放旧轮也不延长空闲期限', async (t) => {
  const f = await connected(t)
  t.mock.timers.tick(70000)
  await f.drop()
  assert.equal(f.hooks.blocked?.(), true)
  assert.ok(f.call.reconnecting)
  t.mock.timers.tick(600)
  await flush()
  assert.equal(f.phases.at(-1), 'ready')
  assert.equal(f.hooks.blocked?.(), false)
  assert.ok(!f.call.reconnecting)
  assert.equal(f.opens(), 1)
  assert.deepEqual(f.ops, ['connect', 'disconnect', 'connect'])
  t.mock.timers.tick(19400)
  assert.ok(f.call.closed)
})
for (const cause of ['manual', 'session', 'lock', 'ended', 'rejected', 'failure', 'repeated']) {
  test('停止重连并释放音轨 ' + cause, async (t) => {
    const f = await connected(t)
    f.call.taskRunning(true)
    if (cause === 'ended') await f.event({ type: 'ended' })
    else if (cause === 'rejected') await f.event({ type: 'state', phase: 'error', message: 'refused' })
    else {
      await f.drop()
      if (cause === 'manual') f.call.close('', false, 'manual')
      if (cause === 'session') f.leave()
      if (cause === 'lock') f.hooks.lost('锁屏', 'locked')
      if (cause === 'failure') f.reject()
    }
    t.mock.timers.tick(600)
    await flush()
    if (cause === 'repeated') await f.drop()
    assert.equal(f.call.closed, true)
    assert.equal(
      f.ops.filter((v) => v === 'connect').length,
      ['failure', 'repeated'].includes(cause) ? 2 : 1,
    )
  })
}
