// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test from 'node:test'
import assert from 'node:assert/strict'
import { TaskReports, reportTool, type EventSource } from '../src/reports/host.ts'
import { focus, taskReports, trackFocus } from '../src/reports/client.ts'
import { McpRegistry } from '../src/mcp/registry.ts'
import { DeviceMcp } from '../src/mcp/device.ts'
import { DeviceTurn } from '../src/device/session.ts'
import { createDeviceHandler } from '../src/device/host.ts'
import { DEVICE_TAG } from '../src/voice-contract.ts'

function source() {
  let listener: Parameters<EventSource>[0] | undefined
  const subscribe: EventSource = (fn) => {
    listener = fn
    return () => {
      listener = undefined
    }
  }
  const emit = (id: string, seq: number, type: string, data: unknown = {}) =>
    listener?.({ id }, { seq, type, data })
  function complete(id: string, start: number, answer: string, question = '查询结果') {
    emit(id, start - 1, 'turn/start')
    emit(id, start, 'user/message', { source: { kind: 'runtime-context' }, content: 'C:/work/private' })
    emit(id, start + 1, 'user/message', { content: [{ type: 'text', text: question }] })
    emit(id, start + 2, 'assistant/message', {
      message: {
        content: [
          { type: 'thinking', text: '隐藏信息' },
          { type: 'text', text: answer },
        ],
      },
    })
    emit(id, start + 3, 'turn/end', { reason: { kind: 'completed' } })
  }
  return { subscribe, emit, complete, active: () => !!listener }
}
test('focus follows the DSH main view, never guesses between sessions, and overrides dispose', () => {
  const a = { id: 'A', running: true, retainedBy: { mainView: 1 } },
    b = { id: 'B', retainedBy: { mainView: 0 } }
  const off = trackFocus({ list: { getSnapshot: () => ({ byId: { a, b } }), subscribe: () => () => {} } })
  assert.deepEqual(focus(), { session: 'A', running: true })
  b.retainedBy.mainView = 1
  assert.equal(focus().session, '')
  a.retainedBy.mainView = 0
  assert.equal(focus().session, 'B')
  off()
  assert.equal(focus().session, '')
  const before = taskReports.mode()
  const custom = taskReports.use('custom'),
    disabled = taskReports.use('off')
  assert.equal(taskReports.mode(), 'off')
  disabled()
  assert.equal(taskReports.mode(), 'custom')
  custom()
  assert.equal(taskReports.mode(), before)
})

test('every committed turn is separate, interrupted reads retry, current query is scoped', () => {
  const r = new McpRegistry(),
    s = source()
  const queue = new TaskReports(r, s.subscribe, () => {})
  queue.focus('main', false)
  s.complete('main', 1, '小熊抱着红苹果。')
  s.complete('other', 1, '汽车换成蓝色了。')
  s.emit('other', 4, 'turn/end', { reason: { kind: 'completed' } })
  s.complete('main', 5, '小熊戴上了帽子。')
  assert.match(queue.read(), /帽子/)
  assert.ok(queue.begin())
  queue.end()
  for (const result of [/当前对话.*红苹果/, /后台对话.*蓝色/, /当前对话.*帽子/]) {
    assert.ok(queue.begin())
    assert.match(queue.read(), result)
    queue.end()
  }
  assert.equal(queue.pending, false)
  queue.close()
  assert.equal(s.active(), false)
  assert.equal(r.get(reportTool), undefined)
})

test('sensitive prompts and results, cancelled turns, and unfinished work never leak through a receipt', () => {
  const s = source()
  const q = new TaskReports(new McpRegistry(), s.subscribe, () => {})
  let seq = 10
  for (const text of [
    '用户密码 abc',
    '说明。手机 13312345678',
    '请执行命令',
    'https://example.com',
    'C:\\data\\foo',
    '张先生的邮箱已更新。',
  ]) {
    s.complete('main', seq, text)
    seq += 5
    assert.ok(q.begin())
    assert.match(q.read(), /详情请在电脑/)
    q.end()
  }
  s.complete('main', seq, '这条回答不应该公开。', '密码在这里')
  assert.ok(q.begin())
  assert.doesNotMatch(q.read(), /公开/)
  q.end()
  s.emit('main', seq + 4, 'turn/start')
  s.emit('main', seq + 5, 'assistant/message', { message: { content: '中间结果' } })
  assert.equal(q.pending, false)
  s.emit('main', seq + 6, 'turn/end', { reason: { kind: 'aborted' } })
  q.begin()
  assert.match(q.read(), /已停止/)
  q.end()
  q.close()
})

test('authenticated call registers only on demand, binds MCP readout to the live key and rejects other tools', async (t) => {
  const registry = new McpRegistry()
  let writes = 0
  registry.api.registerTool(
    { name: 'write', description: 'test', inputSchema: { type: 'object', properties: {} } },
    () => {
      writes++
      return 'done'
    },
  )
  const s = source()
  const life = new AbortController()
  t.after(() => life.abort())
  const format = { sampleRate: 24000, frameMs: 60 } as const
  const replies: { result?: { content?: { text: string }[] }; error?: unknown }[] = []
  const mcp = new DeviceMcp(
    'unit',
    registry,
    format,
    (data) => replies.push(JSON.parse(data).payload),
    () => {},
  )
  const packets: unknown[] = []
  const turn = new DeviceTurn(
    'unit',
    (data) => packets.push(typeof data === 'string' ? JSON.parse(data) : data),
    () => {},
    mcp,
  )
  const status = { phase: 'ready', type: 'state', message: '', format } as const
  const host = createDeviceHandler(
    life.signal,
    () => ({ status, connect: async () => status, disconnect: () => {}, turn }),
    () => ({ deviceId: 'fake', clientId: 'unit' }),
    { registry, subscribe: s.subscribe },
  )
  const key = crypto.randomUUID()
  async function op(op: string, data: object = {}) {
    const response = await host(
      new Request('http://localhost/api/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-xiaozhi-voice': DEVICE_TAG },
        body: JSON.stringify({ key, op, ...data }),
      }),
    )
    if (response.status === 400) return { ok: false, status: 400 }
    return response.json()
  }
  assert.equal((await op('connect', { target: { kind: 'official' } })).directText, true)
  assert.equal(s.active(), false)
  await op('disconnect')
  assert.equal((await op('connect', { target: { kind: 'official' }, reports: true })).reports, true)
  assert.equal(
    (await op('focus', { key: crypto.randomUUID(), session: 'other', running: false })).ok,
    false,
  )
  await op('focus', { session: 'main', running: false })
  let id = 0
  const rpc = (method: string, params = {}) =>
    turn.receive({ type: 'mcp', payload: { jsonrpc: '2.0', id: ++id, method, params } })
  rpc('tools/list')
  s.complete('main', 1, '已修改杯子。')
  s.complete('background', 1, '已添加小熊。')
  for (const [n, result] of [
    [1, /当前对话.*杯子/],
    [2, /后台对话.*小熊/],
    [3, /当前对话.*杯子/],
  ] as const) {
    if (n === 1) {
      assert.equal((await op('reportText', { turn: n, text: 'write' })).status, 400)
      assert.equal((await op('reportText', { turn: n })).ok, true)
      assert.equal((await op('reportText', { turn: n })).ok, false)
      assert.equal((await op('text', { turn: n + 1, text: 'write' })).ok, false)
      assert.match(JSON.stringify(packets), /dsh_task_report/)
      assert.doesNotMatch(JSON.stringify(packets), /杯子|小熊/)
    } else if (n === 2) {
      assert.equal((await op('report', { turn: n })).ok, true)
      await op('finish', { turn: n })
    } else {
      for (const text of ['', '   ', 'x'.repeat(121), 'a\0b', 12]) {
        assert.equal((await op('text', { turn: n, text })).status, 400)
      }
      assert.equal((await op('text', { turn: n, text: '现在什么状态？' })).ok, true)
      assert.deepEqual(packets.at(-1), {
        session_id: 'unit',
        type: 'listen',
        state: 'detect',
        text: '现在什么状态？',
      })
      assert.equal((await op('text', { turn: n, text: '重复' })).ok, false)
    }
    if (n !== 3) {
      rpc('tools/call', { name: 'write' })
      assert.ok(replies.at(-1)?.error)
    }
    rpc('tools/call', { name: reportTool })
    await new Promise((resolve) => setImmediate(resolve))
    assert.match(replies.at(-1)?.result?.content?.[0]?.text ?? '', result)
    await op(n === 3 ? 'abort' : 'reportEnd', { turn: n })
  }
  assert.equal(writes, 0)
  assert.equal((await op('report', { turn: 4 })).ok, false)
  s.complete('main', 11, '没有回复时不能自动重发。')
  await op('focus', { session: 'main', running: false, locale: 'fr' })
  assert.equal((await op('reportText', { turn: 4 })).ok, true)
  assert.match(JSON.stringify(packets.at(-1)), /French/)
  await op('reportEnd', { turn: 4 })
  assert.equal((await op('reportText', { turn: 5 })).ok, false)
  assert.equal(registry.readOnlyTool, undefined)
  assert.equal(
    packets.some((p) => p instanceof Uint8Array),
    false,
  )
  await op('reportsOff')
  assert.equal(s.active(), false)
  assert.equal(registry.get(reportTool), undefined)
  await op('disconnect')
})
