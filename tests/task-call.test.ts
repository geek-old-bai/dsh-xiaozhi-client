// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { OfficialCall, type CallPhase } from '../src/device/live-call.ts'
import { trackFocus, taskReports } from '../src/reports/client.ts'
import type { VoiceGate, VoiceSessionHooks } from '../src/audio/gate.ts'

async function connected(t: TestContext, reports = false) {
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
  mock('document', { hidden: false })
  mock('location', new URL('dsh-app://app/'))
  const counts: number[] = []
  const taskStates: boolean[] = []
  const notices: string[] = []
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
        directText: true, // even a legacy client flag is not a server capability
        reports,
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
      unreadReports: (n) => counts.push(n),
      taskChanged: (value) => taskStates.push(value),
      reportNotice: (message) => notices.push(message),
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
    notices,
    taskStates,
    counts,
    pending: async () => {
      respond(Response.json({ ok: true, unreadReports: 2, events: [] }))
      await flush()
    },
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

test('通话中不把文字当唤醒词，也不合成或发起额外请求', async (t) => {
  const f = await connected(t)
  assert.equal(await f.call.sendText('你好'), false)
  assert.deepEqual(f.ops, ['connect'])
  assert.match(f.notices.at(-1) ?? '', /暂不支持/)
  assert.equal(f.phases.at(-1), 'ready')
})
test('未读回执只更新本地计数，空闲时不发唤醒、语音或合成请求', async (t) => {
  const f = await connected(t, true)
  await f.pending()
  t.mock.timers.tick(30000)
  await flush()
  assert.deepEqual(f.counts, [2])
  assert.deepEqual(f.ops, ['connect', 'focus'])
  assert.equal(f.phases.at(-1), 'ready')
  const release = taskReports.use('off')
  assert.deepEqual(f.counts, [2, 0])
  release()
})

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

for (const mode of ['off', 'custom', 'client'] as const) {
  test(`回执模式 ${mode} 下前后台任务独立保活，最后一个任务结束后重新计时`, async (t) => {
    const rows = {
      front: { id: 'a', running: false, retainedBy: { mainView: 1 } },
      bg: { id: 'b', running: true },
    }
    let notify: () => void = () => {}
    const release = trackFocus({
      list: {
        getSnapshot: () => ({ byId: rows }),
        subscribe(fn) {
          notify = fn
          return () => {}
        },
      },
    })
    const reset = taskReports.use(mode)
    t.after(() => {
      reset()
      release()
    })
    const f = await connected(t)
    t.mock.timers.tick(150000)
    assert.equal(f.call.closed, false)
    rows.front.running = true
    notify()
    rows.bg.running = false
    notify()
    t.mock.timers.tick(95000)
    assert.equal(f.call.closed, false)
    f.call.taskRunning(true)
    rows.front.running = false
    notify()
    t.mock.timers.tick(120000)
    assert.equal(f.call.closed, false)
    f.call.taskRunning(false)
    t.mock.timers.tick(89999)
    notify()
    assert.equal(f.call.closed, false)
    t.mock.timers.tick(1)
    assert.ok(f.call.closed)
    assert.deepEqual(f.taskStates, [true, false])
    assert.deepEqual(
      f.ops.filter((x) => ['focus', 'reportText'].includes(x)),
      [],
    )
  })
}

test('通话中关闭回执仍为后台任务保活，手动挂断立即生效', async (t) => {
  const f = await connected(t, true)
  const release = trackFocus({
    list: {
      getSnapshot: () => ({ byId: { bg: { id: 'other', running: true } } }),
      subscribe: () => () => {},
    },
  })
  const reset = taskReports.use('off')
  t.after(() => {
    reset()
    release()
  })
  t.mock.timers.tick(180000)
  assert.equal(f.call.closed, false)
  f.call.close()
  assert.ok(f.call.closed)
  assert.deepEqual(f.taskStates, [true])
})
