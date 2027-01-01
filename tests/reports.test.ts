// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test from 'node:test'
import assert from 'node:assert/strict'
import { TaskReports, reportTool, type EventSource } from '../src/reports/host.ts'
import { summarize, validCounts, overview } from '../src/reports/workspaces.ts'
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

test('unread results remain separate from current status and local inspection never consumes them', () => {
  const r = new McpRegistry(),
    s = source()
  const queue = new TaskReports(r, s.subscribe, () => {})
  queue.focus('main', false)
  s.complete('main', 1, '小熊抱着红苹果。')
  s.complete('other', 1, '汽车换成蓝色了。')
  s.emit('other', 4, 'turn/end', { reason: { kind: 'completed' } })
  s.complete('main', 5, '小熊戴上了帽子。')
  assert.match(queue.read(), /帽子/)
  assert.equal(queue.unread, 3)
  assert.match(queue.read('unread'), /当前对话.*红苹果/)
  assert.equal(queue.unread, 3)
  assert.match(queue.read(), /帽子/)
  queue.close()
  assert.equal(s.active(), false)
  assert.equal(r.get(reportTool), undefined)
})

test('sensitive prompts and results, cancelled turns, and unfinished work never leak through a receipt', () => {
  const s = source()
  const q = new TaskReports(new McpRegistry(), s.subscribe, () => {})
  q.focus('main', false)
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
    assert.match(q.read(), /详情请在电脑/)
  }
  s.complete('main', seq, '这条回答不应该公开。', '密码在这里')
  assert.doesNotMatch(q.read(), /公开/)
  s.emit('main', seq + 4, 'turn/start')
  s.emit('main', seq + 5, 'assistant/message', { message: { content: '中间结果' } })
  assert.equal(q.unread, 7)
  s.emit('main', seq + 6, 'turn/end', { reason: { kind: 'aborted' } })
  assert.match(q.read(), /已停止/)
  q.close()
})

test('only an active MCP query may take a receipt, preserving other chats and failed or cancelled responses', async (t) => {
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
  let writeFail = false
  const mcp = new DeviceMcp(
    'unit',
    registry,
    format,
    (data) => {
      if (writeFail) throw Error('lost')
      replies.push(JSON.parse(data).payload)
    },
    () => {},
  )
  const packets: unknown[] = []
  let forward: (event: import('../src/device/session.ts').VoiceEvent) => void = () => {}
  let turn = new DeviceTurn(
    'unit',
    (data) => packets.push(typeof data === 'string' ? JSON.parse(data) : data),
    (e) => forward(e),
    mcp,
  )
  const status = { phase: 'ready', type: 'state', message: '', format } as const
  const host = createDeviceHandler(
    life.signal,
    (_, send) => {
      forward = send
      return { status, connect: async () => status, disconnect: () => {}, turn }
    },
    () => ({ deviceId: 'fake', clientId: 'unit' }),
    { registry, subscribe: s.subscribe },
  )
  let key = crypto.randomUUID()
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
  assert.equal((await op('connect', { target: { kind: 'official' } })).directText, undefined)
  assert.equal(s.active(), false)
  await op('disconnect')
  assert.equal((await op('connect', { target: { kind: 'official' }, reports: true })).reports, true)
  assert.equal((await op('focus', { key: crypto.randomUUID(), session: 'other', running: false })).ok, false)
  const counts = {
    count: 2,
    total: 3,
    running: 1,
    visible: 1,
    current: 1,
    groups: [
      [1, 0],
      [2, 1],
    ],
  }
  assert.equal(
    (await op('focus', { session: 'main', running: false, counts: { ...counts, groups: [[1, 2]] } })).status,
    400,
  )
  await op('focus', { session: 'main', running: false, counts })
  let id = 0
  const rpc = (method: string, params = {}) =>
    turn.receive({ type: 'mcp', payload: { jsonrpc: '2.0', id: ++id, method, params } })
  rpc('tools/list')
  s.complete('main', 1, '已修改杯子。')
  s.complete('background', 1, '已添加小熊。')

  const tick = () => new Promise<void>((r) => setImmediate(r))
  assert.equal(packets.length, 0)
  assert.deepEqual(await op('next'), { ok: true, events: [], unreadReports: 2, reportSerial: 2 })
  assert.match((await op('localReport', { after: 0 })).text, /当前对话.*杯子/)
  assert.match((await op('localReport', { after: 1 })).text, /后台对话.*小熊/)
  assert.equal((await op('localReport', { after: -1 })).status, 400)
  assert.equal((await op('localReport', { after: 2 })).text, undefined)
  for (const invalid of ['reportText', 'text', 'report', 'skipReport', 'reportEnd']) {
    assert.equal((await op(invalid, { turn: 1 })).status, 400)
  }
  assert.equal((await op('text', { turn: 1, text: '现在什么状态？' })).status, 400)
  const query = (scope?: string) => rpc('tools/call', { name: reportTool, arguments: scope ? { scope } : {} })
  const result = () => replies.at(-1)?.result?.content?.[0]?.text ?? ''
  query('unread')
  assert.ok(replies.at(-1)?.error)
  const begin = async (turn: number) => {
    assert.ok((await op('listen', { turn })).ok)
    assert.ok((await op('finish', { turn })).ok)
  }
  await begin(1)
  query('all')
  await tick()
  assert.match(result(), /工作区 2.*会话 3.*运行中 1/)
  assert.doesNotMatch(result(), /小熊|杯子/)
  // An overview must not prevent the same spoken turn from resolving its answer.
  query('summary')
  await tick()
  assert.match(result(), /当前对话.*杯子/)
  assert.doesNotMatch(result(), /小熊/)
  assert.equal((await op('localReport', { after: 0 })).serial, 1)
  query('summary')
  assert.ok(replies.at(-1)?.error)
  await op('abort', { turn: 1 })
  await begin(2)
  rpc('tools/call', { name: reportTool, arguments: { scope: 'workspace', workspace: 2 } })
  await tick()
  assert.match(result(), /工作区 2.*运行中 1 \/ 2/)
  await op('abort', { turn: 2 })
  await begin(3)
  turn.receive({ type: 'stt', text: '请读一下当前任务摘要' })
  query('all')
  await tick()
  assert.match(result(), /当前对话.*杯子/)
  assert.doesNotMatch(result(), /小熊|工作区/)
  query('unknown')
  assert.ok(replies.at(-1)?.error)
  query('unread')
  turn.receive({
    type: 'mcp',
    payload: { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: id } },
  })
  await tick()
  await op('abort', { turn: 3 })
  await begin(4)
  query()
  await tick()
  assert.match(result(), /当前对话.*杯子/)
  assert.equal((await op('next')).unreadReports, 1)
  assert.match((await op('localReport', { after: 0 })).text, /后台对话.*小熊/)
  await op('abort', { turn: 4 })
  await begin(5)
  query()
  await tick()
  assert.match(result(), /杯子/)
  await op('abort', { turn: 5 })
  const previous = key
  await op('disconnect', { reconnect: true })
  s.complete('main', 10, '已画好苹果。')
  key = crypto.randomUUID()
  assert.ok((await op('connect', { target: { kind: 'official' }, reports: true, resume: previous })).reports)
  await op('focus', { session: 'main', running: false })
  rpc('tools/list')
  for (const [n, pattern] of [
    [4, /后台对话.*小熊/],
    [5, /当前对话.*苹果/],
    [6, /没有未读/],
  ] as const) {
    await begin(n)
    query('unread')
    await tick()
    assert.match(result(), pattern)
    await op('abort', { turn: n })
  }
  assert.equal(writes, 0)
  assert.doesNotMatch(JSON.stringify(packets), /detect|杯子|小熊|苹果/)
  s.complete('main', 20, '提交未成功。')
  await begin(7)
  writeFail = true
  query('unread')
  await tick()
  writeFail = false
  const check = new DeviceMcp(
    'unit',
    registry,
    format,
    (data) => replies.push(JSON.parse(data).payload),
    () => {},
  )
  check.receive({ payload: { jsonrpc: '2.0', method: 'tools/list', id: ++id } })
  check.listen()
  check.finish()
  check.receive({
    payload: {
      jsonrpc: '2.0',
      method: 'tools/call',
      id: ++id,
      params: { name: reportTool, arguments: { scope: 'unread' } },
    },
  })
  await tick()
  assert.match(result(), /提交未成功/)
  check.close()
  await op('reportsOff')
  assert.equal(s.active(), false)
  assert.equal(registry.get(reportTool), undefined)
  await op('disconnect')
  const target = { kind: 'official' }
  // A failed MCP socket write closes its instance. A new call gets a fresh protocol.
  turn = new DeviceTurn(
    'unit',
    () => {},
    () => {},
    new DeviceMcp(
      'unit',
      registry,
      format,
      (data) => replies.push(JSON.parse(data).payload),
      () => {},
    ),
  )
  const watch = crypto.randomUUID()
  const waiting = op('standby', { key: watch, target })
  await tick()
  assert.ok(s.active())
  assert.equal((await op('standby', { target })).ok, false)
  s.complete('background', 50, '小熊换了蓝外套。')
  assert.deepEqual(await waiting, { ok: true, pending: true })
  s.complete('main', 100, '苹果画好了。')
  key = crypto.randomUUID()
  assert.ok((await op('connect', { target, reports: true, resume: watch })).reports)
  await op('standbyOff', { key: watch })
  await op('focus', { session: 'main', running: false })
  assert.equal((await op('next')).unreadReports, 2)
  assert.match((await op('localReport', { after: 0 })).text, /后台对话.*蓝外套/)
  rpc('tools/list')
  for (const [n, scope, text] of [
    [1, 'latest', /当前对话.*苹果/],
    [2, 'unread', /后台对话.*蓝外套/],
    [3, 'unread', /当前对话.*苹果/],
    [4, 'latest', /当前对话.*苹果/],
  ] as const) {
    await begin(n)
    query(scope)
    await tick()
    assert.match(result(), text)
    await op('abort', { turn: n })
  }
  await op('disconnect')
  const next = op('standby', { key: watch, target })
  await tick()
  await op('standbyOff', { key: watch })
  assert.equal((await next).ok, false)
  assert.equal(s.active(), false)
  assert.equal(registry.get(reportTool), undefined)
})

test('按工作区汇总所有会话，区分同目录工作区、后台、归档、空白与非目录成员', () => {
  const a = { id: 'a', cwd: 'private', running: false, retainedBy: { mainView: 1 } },
    b = { ...a, id: 'b', running: true }
  const byId = {
    a,
    b,
    c: { id: 'c', running: true },
    old: { id: 'old' },
    blank: { id: 'blank', blank: true },
    ghost: { id: 'ghost', running: true },
  }
  const snapshot = summarize(
    { getSnapshot: () => ({ ids: ['a', 'b', 'c', 'old', 'blank'], byId }), subscribe: () => () => {} },
    {
      getSnapshot: () => ({
        items: [{ sessionIds: ['a', 'c'] }, { sessionIds: ['b', 'c'] }],
        archivedSessionIds: ['old'],
      }),
      subscribe: () => () => {},
    },
  )
  assert.deepEqual(snapshot, {
    count: 2,
    total: 3,
    running: 2,
    current: 0,
    visible: 2,
    groups: [
      [2, 1],
      [1, 1],
    ],
  })
  assert.ok(validCounts(snapshot))
  assert.doesNotMatch(JSON.stringify(snapshot), /private|ghost/)
  const q = new TaskReports(new McpRegistry(), source().subscribe, () => {})
  q.focus('', false, 'zh', snapshot)
  assert.match(q.read(), /会话 3.*运行中 2/)
  assert.match(overview(snapshot, 'en', 2), /Running 1 \/ 1/)
  q.close()
})
test('官方只按序号提交一次脱敏文字，拒绝任意文本或触发工具，回执可继续查询', async (t) => {
  const sourceEvents = source(),
    life = new AbortController()
  t.after(() => life.abort())
  const packets: string[] = []
  const turn = new DeviceTurn(
    'test',
    (data) => packets.push(String(data)),
    () => {},
  )
  const status = {
    phase: 'ready',
    type: 'state',
    message: '',
    format: { sampleRate: 24000, frameMs: 60 },
  } as const
  const host = createDeviceHandler(
    life.signal,
    () => ({ status, connect: async () => status, disconnect: () => {}, turn }),
    () => ({ deviceId: 'fake', clientId: 'unit' }),
    { registry: new McpRegistry(), subscribe: sourceEvents.subscribe },
  )
  const key = crypto.randomUUID()
  const op = async (op: string, data: object) =>
    host(
      new Request('http://localhost/api/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-xiaozhi-voice': DEVICE_TAG },
        body: JSON.stringify({ op, key, ...data }),
      }),
    )
  assert.ok((await (await op('connect', { target: { kind: 'official' }, reports: true })).json()).receiptText)
  sourceEvents.complete('b', 1, '小熊画好了。')
  assert.equal((await op('notifyReceipt', { serial: 1, text: '禁止' })).status, 400)
  assert.equal((await (await op('notifyReceipt', { serial: 1 })).json()).ok, true)
  assert.equal((await (await op('notifyReceipt', { serial: 1 })).json()).ok, false)
  assert.equal(packets.length, 1)
  assert.deepEqual(JSON.parse(packets[0]!), {
    session_id: 'test',
    type: 'text',
    text: '后台对话，本轮已完成。小熊画好了。',
  })
  assert.match((await (await op('localReport', { after: 0 })).json()).text, /小熊/)
  await op('disconnect', {})
})

import { readHistory, type ReportEvent } from '../src/reports/history.ts'

function attached(answer = '小熊抱着红苹果。', question = '画一只小熊') {
  const rows: ReportEvent[] = []
  const add = (type: string, data: unknown) => rows.push({ type, data, seq: rows.length })
  add('turn/start', { turn: 1 })
  add('user/message', { source: { kind: 'runtime-context' }, content: 'C:/work/private' })
  add('user/message', { content: [{ type: 'text', text: question }] })
  add('assistant/message', { message: { content: '开始处理。' } })
  add('tool/call', { arguments: 'private' })
  add('assistant/message', {
    message: {
      content: [
        { type: 'thinking', text: '不要公开' },
        { type: 'text', text: answer },
      ],
    },
  })
  add('turn/end', { reason: { kind: 'completed' } })
  const session = {
    id: 'A',
    get seq() {
      return rows.length
    },
    inheritedEventCount: 0,
    async readEvents(from: number, to: number) {
      return rows.slice(from, to)
    },
  }
  const store = { get: (id: string) => (id === 'A' ? session : undefined) }
  return { session, read: readHistory(() => store), add }
}
test('standalone: misrouted spoken summary, counts only, stale hints, multiple sessions', async () => {
  const s = source(),
    registry = new McpRegistry()
  const q = new TaskReports(registry, s.subscribe, () => {})
  const { handler } = registry.get(reportTool)!
  const signal = new AbortController().signal
  const query = (scope: string) => handler({ scope }, { signal })
  const counts = {
    count: 11,
    current: 11,
    groups: Array.from({ length: 11 }, (_, i): [number, number] => [i === 10 ? 27 : 0, 0]),
    total: 27,
    running: 0,
    visible: 1,
  }
  q.focus('A', false, 'zh', counts)
  s.complete('A', 1, '小熊戴上蓝帽子。')
  s.complete('B', 1, '另一幅作品完成了。')
  q.request('帮我读一下当前任务的摘要')
  assert.match(await query('all'), /蓝帽子/)
  q.request()
  assert.match(await query('all'), /工作区 11.*会话 27/)
  q.request('读一下工作区11的任务内容')
  assert.match(await handler({ scope: 'workspace', workspace: 11 }, { signal }), /蓝帽子/)
  q.request('读一下工作区2的任务内容')
  assert.doesNotMatch(await query('latest'), /帽子|作品/)
  q.request('不要读摘要，只报数量')
  assert.doesNotMatch(await query('summary'), /帽子|作品/)
  assert.doesNotMatch(await query('all'), /帽子|作品/)
  q.focus('', false, 'zh', { ...counts, visible: 2, current: 0 })
  q.request('读当前对话摘要')
  assert.doesNotMatch(await query('latest'), /帽子|作品/)
  assert.match(await query('all'), /没有可确认/)
  q.request('最近任务的摘要')
  assert.match(await query('all'), /后台对话.*作品/)
  assert.equal(q.unread, 2)
  q.close()
})
test('summary is read on demand from the live chat only and never becomes a notification', async () => {
  const s = source(),
    registry = new McpRegistry()
  const { read } = attached()
  let reads = 0
  const q = new TaskReports(
    registry,
    s.subscribe,
    () => assert.fail('unexpected proactive history'),
    'zh',
    async (id, signal) => {
      reads++
      return read(id, signal)
    },
  )
  q.focus('A', false)
  const { handler } = registry.get(reportTool)!
  const signal = new AbortController().signal
  const query = (scope: string) => handler({ scope }, { signal })
  await query('all')
  await query('current')
  await query('unread')
  assert.equal(reads, 0)
  assert.equal(await query('summary'), '当前对话，本轮已完成。小熊抱着红苹果。')
  assert.equal(await query('latest'), '当前对话，本轮已完成。小熊抱着红苹果。')
  assert.equal(q.unread, 0)
  assert.equal(q.serial, 0)
  const result = query('summary')
  q.focus('B', false)
  q.focus('A', false)
  assert.doesNotMatch(await result, /小熊/)
  q.close()
})
test('history refuses sensitive, incomplete, inherited, cancelled and stale reads', async () => {
  const ac = new AbortController()
  for (const reader of [
    attached('密码 123456。'),
    attached('内容不能外发', '用户的电话号码'),
    attached('C:/private/file.txt'),
  ]) {
    assert.equal((await reader.read('A', ac.signal))?.summary, undefined)
  }
  const { session, read, add } = attached()
  session.inheritedEventCount = 1
  assert.equal(await read('A', ac.signal), undefined)
  session.inheritedEventCount = 0
  const stale = read('A', ac.signal)
  add('turn/start', { turn: 2 })
  assert.equal(await stale, undefined)
  assert.equal(await read('A', ac.signal), undefined)
  const controller = new AbortController()
  const cancelled = attached().read('A', controller.signal)
  controller.abort()
  assert.equal(await cancelled, undefined)
})
