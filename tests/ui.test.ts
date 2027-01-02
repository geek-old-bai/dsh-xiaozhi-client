// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test from 'node:test'
import type { XiaozhiService } from '../src/service.ts'
import { controller } from '../src/ui/controller.ts'
import { chatBody } from '../src/ui/chat/shell.ts'

function fixture(shared = false) {
  const life = new AbortController()
  let eventsRef: Parameters<XiaozhiService['callCurrent']>[0] | undefined
  let taskChanged: ((value: boolean) => void) | undefined
  let paused: (value: boolean) => void = () => {}
  const ops: string[] = []
  const resumed: string[] = []
  let settings = { word: '你好小智', wake: 'sherpa', vad: 'silero', echo: 'aec3' }
  const core = {
    defaults: settings,
    readSettings: () => settings,
    saveSettings: (value: typeof settings) => {
      settings = value
    },
    ota: { activation: async () => ({ state: 'code', code: '123456' }) },
    checkVoiceRoutes: async () => ({ ok: true }),
    typedAudio: async () => assert.fail('system speech must not run'),
    prepareVoice: async () => {
      ops.push('prepare')
    },
    observe(listener: (m: { inputPaused: boolean }) => void) {
      paused = (inputPaused) => listener({ inputPaused })
    },
    callCurrent(events: Parameters<XiaozhiService['callCurrent']>[0]) {
      eventsRef = events
      taskChanged = events.taskChanged
      return {
        disconnected: Promise.resolve(),
        async start(mode: string, inbox?: string) {
          if (inbox) resumed.push(inbox)
          ops.push(mode)
          events.state('ready')
        },
        async sendText(text: string) {
          assert.match(text, /^消息\d+$/)
          events.begin()
          events.caption('device', '收到')
          events.state('ready')
          return true
        },
        close() {
          ops.push('close')
        },
      }
    },
  }
  const panel = controller(core as unknown as XiaozhiService, life.signal, shared)
  return {
    panel,
    life,
    ops,
    resumed,
    events: () => eventsRef!,
    pause: (value: boolean) => paused(value),
    task: (running: boolean) => taskChanged?.(running),
  }
}

test('持续静音才显示重试提示，复核通过或挂断后清除且不会丢失通话状态', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { panel, pause, life } = fixture()
  t.after(() => life.abort())
  await panel.start()
  pause(true)
  t.mock.timers.tick(3000)
  pause(true)
  assert.equal(panel.snapshot().inputDelayed, false)
  t.mock.timers.tick(1000)
  assert.equal(panel.snapshot().inputDelayed, true)
  assert.equal(panel.snapshot().phase, 'ready')
  pause(false)
  assert.equal(panel.snapshot().inputDelayed, false)
  assert.equal(panel.snapshot().inputPaused, false)
  pause(true)
  panel.hangup()
  t.mock.timers.tick(5000)
  assert.equal(panel.snapshot().inputDelayed, false)
  assert.equal(panel.snapshot().phase, 'idle')
})

test('仅已接通的语音因空闲或意外断线后等待新回执，取消和隐藏窗口阻止迟到的重连', async (t) => {
  const page = Object.assign(new EventTarget(), { hidden: false })
  const win = {} as { top?: unknown }
  win.top = win
  const watches: { key: string; resolve: (value: Response) => void }[] = []
  const storage = new Map<string, string>()
  const mocks = {
    window: win,
    document: page,
    location: new URL('http://localhost:4175/'),
    localStorage: { getItem: (k: string) => storage.get(k) ?? null },
    fetch: async (_: string, req: RequestInit) => {
      const { op, key } = JSON.parse(String(req.body))
      if (op === 'standby') return new Promise<Response>((resolve) => watches.push({ key, resolve }))
      return Response.json({ ok: true })
    },
  }
  for (const [name, value] of Object.entries(mocks)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() =>
      old ? void Object.defineProperty(globalThis, name, old) : void Reflect.deleteProperty(globalThis, name),
    )
  }
  const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
  const f = fixture(true)
  t.after(() => f.life.abort())
  assert.equal(watches.length, 0)
  await f.panel.start()
  for (const reason of ['idle', 'transport', 'reconnectFailed'] as const) {
    f.events().ended('', false, reason)
    await tick()
    assert.equal(f.panel.snapshot().awaitingReport, true)
    const watch = watches.shift()!
    watch.resolve(Response.json({ ok: true, pending: true }))
    await tick()
    assert.equal(f.resumed.at(-1), watch.key)
    assert.equal(f.panel.snapshot().phase, 'ready')
  }
  f.panel.hangup()
  await tick()
  assert.equal(watches.length, 0)
  for (const reason of ['manual', 'locked', 'hidden', 'ended', 'setup', 'session'] as const) {
    await f.panel.start()
    f.events().ended('', false, reason)
    await tick()
    assert.equal(watches.length, 0)
  }
  for (const [key, value] of [
    ['xiaozhi-client.call.v1', JSON.stringify({ reconnect: false })],
    ['xiaozhi-client.task-reports.v1.local-readout', 'off'],
    ['xiaozhi-client.task-reports.v1', 'off'],
  ] as const) {
    storage.set(key, value)
    await f.panel.start()
    f.events().ended('', false, 'idle')
    await tick()
    assert.equal(watches.length, 0)
    storage.delete(key)
  }
  for (const cancel of ['hangup', 'hidden']) {
    await f.panel.start()
    f.events().ended('', false, 'idle')
    await tick()
    if (cancel === 'hangup') f.panel.hangup()
    else {
      page.hidden = true
      page.dispatchEvent(new Event('visibilitychange'))
    }
    watches.shift()!.resolve(Response.json({ ok: true, pending: true }))
    await tick()
    assert.equal(f.panel.snapshot().phase, 'idle')
    assert.equal(f.panel.snapshot().awaitingReport, false)
  }
  assert.equal(f.resumed.length, 3)
})

test('任务标记只属于本次通话，挂断后忽略旧回调', async () => {
  const { panel, life, task } = fixture()
  await panel.start()
  task(true)
  assert.equal(panel.snapshot().taskRunning, true)
  panel.hangup()
  task(true)
  assert.equal(panel.snapshot().taskRunning, false)
  assert.equal(panel.snapshot().phase, 'idle')
  life.abort()
})

test('official chat shell has one composer, with no project actions by default', () => {
  const base = chatBody()
  assert.equal(base.match(/id="chatForm"/g)?.length, 1)
  assert.match(base, /id="chatVoice"/)
  assert.doesNotMatch(base, /chatDsh|taskCancel|chatReview|chatWorkspace/)
  const extension = chatBody({ tools: '<button id="extra">自定义</button>' })
  assert.equal(extension.match(/id="extra"/g)?.length, 1)
  assert.equal(extension.match(/id="chatForm"/g)?.length, 1)
})

test('默认对话面板分开草稿、任务状态和通话控制，不重复提供发送入口', () => {
  const html = chatBody()
  assert.match(html, /id="draftToggle" aria-expanded="false" aria-controls="chatForm"/)
  assert.match(html, /id="chatTask" role="status" hidden/)
  assert.match(html, /id="chatReceipts" role="status" hidden/)
  assert.equal(html.match(/type="submit"/g)?.length, 1)
  assert.match(html, /id="chatEnd" hidden/)
  assert.match(html, /id="chatBreak" hidden/)
})

test('unsupported typing cannot dial, open a microphone or submit during a call', async (t) => {
  const { panel, life, ops } = fixture()
  Object.defineProperty(globalThis, 'document', { value: { hidden: false }, configurable: true })
  t.after(() => {
    life.abort()
    Reflect.deleteProperty(globalThis, 'document')
  })
  assert.equal(await panel.send('消息1'), false)
  assert.match(panel.snapshot().message, /暂不支持/)
  assert.deepEqual(ops, [])
  await panel.start()
  assert.equal(await panel.send('消息2'), false)
  assert.deepEqual(ops, ['prepare', 'voice'])
  assert.equal(panel.snapshot().phase, 'ready')
  assert.equal(panel.snapshot().userText, '')
})
test('voice history and unread count stay separate and are cleared on their own boundaries', async () => {
  const { panel, life, events } = fixture()
  await panel.start()
  events().unreadReports?.(2)
  for (let i = 0; i < 24; i++) {
    events().begin()
    events().caption('child', '消息' + i)
    events().caption('device', '收到')
  }
  assert.equal(panel.snapshot().history.length, 19)
  assert.equal(panel.snapshot().userText, '消息23')
  panel.clearHistory()
  assert.equal(panel.snapshot().assistantText, '')
  assert.equal(panel.snapshot().unreadReports, 2)
  panel.hangup()
  events().unreadReports?.(3)
  assert.equal(panel.snapshot().unreadReports, 0)
  life.abort()
})

test('activation is transient and an unloaded panel cannot reopen capture', async () => {
  const { panel, life, ops } = fixture()
  await panel.getCode()
  assert.equal(panel.snapshot().code, '123456')
  panel.configure({ vad: 'adaptive' })
  await panel.start()
  assert.equal(panel.snapshot().code, '')
  assert.equal(panel.snapshot().vad, 'adaptive')
  await panel.start()
  life.abort()
  await panel.start()
  assert.deepEqual(ops, ['prepare', 'voice', 'close'])
  assert.equal(panel.snapshot().phase, 'idle')
})

test('hanging up during asynchronous preparation prevents a late call', async () => {
  const { panel, life, ops } = fixture()
  const starting = panel.start()
  panel.hangup()
  await starting
  assert.deepEqual(ops, [])
  assert.equal(panel.snapshot().phase, 'idle')
  life.abort()
})
