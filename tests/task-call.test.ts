// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { OfficialCall, type CallPhase } from '../src/device/live-call.ts'
import { trackFocus, taskReports } from '../src/reports/client.ts'
import { callPreferences, saveCallPreferences } from '../src/call-preferences.ts'
import type { VoiceGate, VoiceSessionHooks } from '../src/audio/gate.ts'

async function connected(
  t: TestContext,
  reports = false,
  synth?: () => Promise<Response>,
  selfHosted = false,
) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100000 })
  const mock = (key: string, value: unknown) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const trace: string[] = []
  const context = {
    state: 'running',
    resume: async () => {},
    decodeAudioData: async () => ({ duration: 3 }),
    createBufferSource: () => ({
      connect() {},
      disconnect() {},
      start() {
        trace.push('play')
      },
      stop() {
        trace.push('stop')
      },
    }),
  }
  class Codec {
    configure() {}
    async flush() {}
    close() {}
  }
  mock('AudioEncoder', Codec)
  mock('AudioDecoder', Codec)
  const storage = new Map<string, string>()
  mock('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  const window = { localStorage, AudioEncoder: true, AudioDecoder: true, AudioWorkletNode: true }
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
    trace.push(op)
    if (op === 'localReport')
      return Response.json({
        ok: true,
        serial: JSON.parse(String(request.body)).after + 1,
        text: '当前对话，已画好苹果。',
      })
    if (op === 'speak') return synth ? synth() : Response.json({ ok: true, data: 'UklGRgAA' })
    if (op === 'connect')
      return Response.json({
        ok: !reject,
        textChat: true,
        deviceCall: true,
        receiptText: true,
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
      return {
        playback: { context, bus: {} },
        setEngaged() {},
        reset() {},
        connected() {},
      } as unknown as VoiceGate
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
    undefined,
    selfHosted ? { kind: 'selfHosted', ota: 'http://127.0.0.1:8003/xiaozhi/ota/' } : undefined,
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
    trace,
    report: async (serial = 1, events: object[] = []) => {
      respond(Response.json({ ok: true, reportSerial: serial, unreadReports: serial, events }))
      await flush()
    },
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
test('旧宿主未提供回执序号时只更新本地计数，空闲时不发唤醒、语音或合成请求', async (t) => {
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

test('任务期间保活，结束后完整计时 240 秒，重复通知不续期', async (t) => {
  const { call } = await connected(t)
  t.mock.timers.tick(81000)
  call.taskRunning(true)
  t.mock.timers.tick(360000)
  assert.equal(call.closed, false)
  call.taskRunning(false)
  t.mock.timers.tick(239999)
  call.taskRunning(false)
  assert.equal(call.closed, false)
  t.mock.timers.tick(1)
  assert.equal(call.closed, true)
})
test('长期保活可实时切换，隐藏悬浮机器人不重置时限', async (t) => {
  const { call } = await connected(t)
  assert.equal(callPreferences().idleSeconds, 240)
  saveCallPreferences({ idleSeconds: 0 })
  t.mock.timers.tick(86400000)
  assert.equal(call.closed, false)
  saveCallPreferences({ idleSeconds: 3600 })
  t.mock.timers.tick(3599999)
  saveCallPreferences({ floating: false })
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
  t.mock.timers.tick(169400)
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
    assert.equal(f.ops.filter((v) => v === 'connect').length, ['failure', 'repeated'].includes(cause) ? 2 : 1)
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
    t.mock.timers.tick(239999)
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

test('官方默认本机朗读一次，保留 MCP 未读，不上传文字或合成音频', async (t) => {
  const f = await connected(t, true)
  assert.equal(taskReports.localReadout(), true)
  assert.equal(taskReports.delivery(), 'local')
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  assert.deepEqual(f.trace.slice(-3), ['localReport', 'speak', 'play'])
  await f.report()
  t.mock.timers.tick(9000)
  await flush()
  assert.deepEqual(f.ops, ['connect', 'focus', 'localReport', 'speak'])
  assert.deepEqual(f.counts, [1])
})

test('官方与自建服务分别保存回执选择，切换设置不改变已连接的官方通话', async (t) => {
  const f = await connected(t, true)
  const key = 'xiaozhi-client.server.v1'
  const hosted = JSON.stringify({ kind: 'selfHosted', ota: 'http://127.0.0.1:8003/xiaozhi/ota/' })
  localStorage.setItem(key, hosted)
  assert.equal(taskReports.delivery(), 'xiaozhi')
  taskReports.delivery('local')
  localStorage.setItem(key, JSON.stringify({ kind: 'official' }))
  assert.equal(taskReports.delivery(), 'local')
  taskReports.delivery('xiaozhi')
  localStorage.setItem(key, hosted)
  assert.equal(taskReports.delivery(), 'local')
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  assert.equal(f.trace.at(-1), 'notifyReceipt')
})

test('升级保留已关闭的自动上报及原有明确选择', async (t) => {
  const f = await connected(t, true)
  localStorage.setItem('xiaozhi-client.task-reports.v1.local-readout', 'off')
  localStorage.setItem('xiaozhi-client.task-reports.v1.delivery', 'local')
  assert.equal(taskReports.delivery(undefined, 'selfHosted'), 'local')
  await f.report()
  t.mock.timers.tick(1000)
  await flush()
  assert.deepEqual(f.ops, ['connect', 'focus'])
  assert.deepEqual(f.counts, [1])
})

test('官方显式选择文字后按序提交回执，不开合成，不伪造播报确认，不触发等待', async (t) => {
  const f = await connected(t, true)
  taskReports.delivery('xiaozhi')
  assert.equal(taskReports.delivery(), 'xiaozhi')
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  assert.deepEqual(f.ops, ['connect', 'focus', 'localReport', 'notifyReceipt'])
  assert.equal(f.phases.at(-1), 'ready')
  assert.match(f.notices.at(-1) ?? '', /官方未确认/)
  await f.report()
  t.mock.timers.tick(9000)
  await flush()
  assert.equal(f.ops.filter((op) => op === 'notifyReceipt').length, 1)
  assert.deepEqual(f.counts, [1])
})

test('自建服务选择本机朗读后不发送摘要', async (t) => {
  const f = await connected(t, true, undefined, true)
  taskReports.delivery('local', 'selfHosted')
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  assert.equal(f.trace.at(-1), 'play')
  assert.ok(!f.ops.includes('announce') && !f.ops.includes('notifyReceipt'))
})

test('回执等待小智听完、思考和播完，插话先同步停掉本机 TTS 再开启新一轮', async (t) => {
  const f = await connected(t, true)
  f.hooks.start()
  await f.report()
  const wait = async () => {
    t.mock.timers.tick(1000)
    await flush()
  }
  await wait()
  assert.equal(f.phases.at(-1), 'hearing')
  f.hooks.utterance(new Int16Array(0))
  await flush()
  assert.equal(f.phases.at(-1), 'waiting')
  await wait()
  const speak = (active: boolean) => f.report(1, [{ turn: 1, event: { type: 'speaking', active } }])
  await speak(true)
  assert.equal(f.phases.at(-1), 'speaking')
  await wait()
  assert.ok(!f.ops.includes('speak'))
  await speak(false)
  await wait()
  assert.equal(f.phases.at(-1), 'ready')
  assert.deepEqual(f.trace.slice(-3), ['localReport', 'speak', 'play'])
  f.hooks.start()
  await flush()
  assert.deepEqual(f.trace.slice(-2), ['stop', 'listen'])
  assert.deepEqual(f.counts, [1])
  assert.ok(!f.ops.includes('opus') && !f.ops.includes('speak-dsh'))
})

test('本机打断只停回执，不向官方发送 abort，不重读，下一轮仍能朗读', async (t) => {
  const f = await connected(t, true)
  taskReports.delivery('local')
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  assert.equal(f.trace.at(-1), 'play')
  f.call.interrupt()
  assert.equal(f.trace.at(-1), 'stop')
  await f.report()
  t.mock.timers.tick(5000)
  await flush()
  assert.equal(f.ops.filter((op) => op === 'speak').length, 1)
  assert.ok(!f.ops.includes('abort'))
  await f.report(2)
  t.mock.timers.tick(800)
  await flush()
  assert.equal(f.trace.at(-1), 'play')
  f.call.close()
  assert.ok(f.trace.includes('disconnect'))
  assert.deepEqual(f.trace.slice(-2), ['stop', 'disconnect'])
})

test('关闭本机朗读立即静音，保留小智 MCP 查询和未读数量', async (t) => {
  const f = await connected(t, true)
  taskReports.delivery('local')
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  assert.equal(f.trace.at(-1), 'play')
  taskReports.localReadout(false)
  assert.equal(f.trace.at(-1), 'stop')
  await f.report(2)
  t.mock.timers.tick(1500)
  await flush()
  assert.deepEqual(f.counts, [1, 2])
  assert.equal(f.ops.filter((op) => op === 'speak').length, 1)
  assert.ok(!f.ops.includes('reportsOff'))
})

test('等待合成期间用户开始说话，晚到的音频不能抢播或插入小智对话', async (t) => {
  let complete!: (res: Response) => void
  const f = await connected(
    t,
    true,
    () =>
      new Promise((resolve) => {
        complete = resolve
      }),
  )
  taskReports.delivery('local')
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  assert.equal(f.trace.at(-1), 'speak')
  f.hooks.start()
  complete(Response.json({ ok: true, data: 'UklGRgAA' }))
  await flush()
  assert.equal(f.phases.at(-1), 'hearing')
  assert.ok(!f.trace.includes('play'))
  assert.deepEqual(f.counts, [1])
})

test('本机合成失败不重试、不切到云端、不影响小智通话', async (t) => {
  const f = await connected(t, true, async () => Response.json({ ok: false }))
  taskReports.delivery('local')
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  t.mock.timers.tick(8000)
  await flush()
  assert.match(f.notices.at(-1) ?? '', /本机朗读不可用/)
  assert.deepEqual(f.ops, ['connect', 'focus', 'localReport', 'speak'])
  assert.equal(f.call.closed, false)
  assert.deepEqual(f.counts, [1])
})

test('连续回执逐个朗读，唤醒立即打断，保留官方查询队列', async (t) => {
  const f = await connected(t, true)
  taskReports.delivery('local')
  await f.report(2)
  t.mock.timers.tick(800)
  await flush()
  t.mock.timers.tick(4500)
  await flush()
  t.mock.timers.tick(800)
  await flush()
  assert.deepEqual(
    f.trace.filter((v) => v === 'play' || v === 'stop'),
    ['play', 'stop', 'play'],
  )
  f.hooks.wake?.('open', true)
  assert.equal(f.trace.at(-1), 'stop')
  assert.deepEqual(f.counts, [2])
  assert.equal(f.call.closed, false)
})

test('自建服务先请求设备播报，八秒静音则提示未确认，不自动补读', async (t) => {
  const f = await connected(t, true, undefined, true)
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  assert.equal(f.trace.at(-1), 'announce')
  assert.equal(f.phases.at(-1), 'waiting')
  t.mock.timers.tick(8000)
  await flush()
  assert.equal(f.trace.at(-1), 'abort')
  t.mock.timers.tick(800)
  await flush()
  assert.match(f.notices.at(-1) ?? '', /未确认/)
  assert.equal(f.ops.filter((v) => v === 'announce').length, 1)
  assert.equal(f.ops.filter((v) => v === 'speak').length, 0)
})
test('自建回执被用户打断时不触发本机重读，文字单独走 chat', async (t) => {
  const f = await connected(t, true, undefined, true)
  await f.report()
  t.mock.timers.tick(800)
  await flush()
  f.call.interrupt()
  t.mock.timers.tick(10000)
  await flush()
  assert.ok(!f.ops.includes('speak'))
  assert.equal(await f.call.sendText('请画小熊'), true)
  assert.equal(f.trace.at(-1), 'chat')
  assert.equal(await f.call.sendText('请画小熊'), false)
  assert.ok(!f.ops.includes('listen'))
  t.mock.timers.tick(28000)
  await flush()
  assert.equal(f.ops.filter((op) => op === 'chat').length, 1)
  assert.match(f.notices.at(-1) ?? '', /未自动重发/)
})
