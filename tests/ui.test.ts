// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test from 'node:test'
import type { XiaozhiService } from '../src/service.ts'
import { controller } from '../src/ui/controller.ts'
import { chatBody } from '../src/ui/chat/shell.ts'

function fixture() {
  const life = new AbortController()
  let taskChanged: ((value: boolean) => void) | undefined
  const ops: string[] = []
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
    observe: () => {},
    callCurrent(events: Parameters<XiaozhiService['callCurrent']>[0]) {
      taskChanged = events.taskChanged
      return {
        async start(mode: string) {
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
  const panel = controller(core as unknown as XiaozhiService, life.signal)
  return { panel, life, ops, task: (running: boolean) => taskChanged?.(running) }
}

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

test('text uses one connection, keeps recent turns and never opens capture', async (t) => {
  const { panel, life, ops } = fixture()
  const doc = { hidden: false }
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true })
  t.after(() => {
    life.abort()
    Reflect.deleteProperty(globalThis, 'document')
  })
  assert.equal(await panel.send(' '), false)
  assert.equal(await panel.send('字'.repeat(121)), false)
  for (let i = 0; i < 24; i++) assert.equal(await panel.send('消息' + i), true)
  assert.deepEqual(ops, ['text'])
  assert.equal(panel.snapshot().history.length, 19)
  assert.equal(panel.snapshot().userText, '消息23')
  assert.equal(panel.snapshot().assistantText, '收到')
  doc.hidden = true
  assert.equal(await panel.send('隐藏'), false)
  panel.clearHistory()
  assert.equal(panel.snapshot().userText, '')
  assert.equal(panel.snapshot().history.length, 0)
  panel.hangup()
  assert.deepEqual(ops, ['text', 'close'])
})

test('a connected voice session accepts text without a second call or TTS', async (t) => {
  const { panel, life, ops } = fixture()
  Object.defineProperty(globalThis, 'document', { value: { hidden: false }, configurable: true })
  t.after(() => {
    life.abort()
    Reflect.deleteProperty(globalThis, 'document')
  })
  await panel.start()
  assert.equal(await panel.send('消息1'), true)
  assert.equal(panel.snapshot().typed, false)
  assert.equal(panel.snapshot().userText, '消息1')
  assert.deepEqual(ops, ['prepare', 'voice'])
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
