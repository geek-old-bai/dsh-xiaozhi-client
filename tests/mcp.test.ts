// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DeviceMcp } from '../src/mcp/device.ts'
import { McpRegistry, deviceStatus } from '../src/mcp/registry.ts'
import { DeviceTurn } from '../src/device/session.ts'
import type { McpTool, XiaozhiMcp } from '@geek-old-bai/dsh-xiaozhi-client/mcp'
import { apply } from '../src/index.ts'

const definition = (): McpTool => ({
  name: 'example.convert',
  description: '换算单位',
  inputSchema: {
    type: 'object',
    properties: {
      amount: { type: 'integer' },
      unit: { type: 'string', enum: ['cm', 'mm'] },
      rounded: { type: 'boolean' },
    },
    required: ['amount', 'unit'],
  },
})
const args = { amount: 2, unit: 'cm' }
const flush = () => new Promise<void>((resolve) => setImmediate(resolve))
function setup(registry = new McpRegistry()) {
  const replies: {
    id: number
    result?: {
      tools?: McpTool[]
      protocolVersion?: string
      content?: { text: string }[]
      isError?: boolean
      resultType?: string
    }
    error?: { code: number }
  }[] = []
  const mcp = new DeviceMcp(
    'session',
    registry,
    { sampleRate: 24000, frameMs: 60 },
    (data) => {
      const packet = JSON.parse(data)
      assert.equal(packet.session_id, 'session')
      replies.push(packet.payload)
    },
    () => {},
  )
  const turn = new DeviceTurn(
    'session',
    () => {},
    () => {},
    mcp,
  )
  let seq = 0
  const rpc = (method: string, params: object = {}, id = ++seq) =>
    turn.receive({ type: 'mcp', payload: { jsonrpc: '2.0', id, method, params } })
  const list = () => {
    rpc('tools/list')
    return replies.at(-1)?.result?.tools?.map((tool) => tool.name)
  }
  const call = (input: unknown = args, id?: number) =>
    rpc('tools/call', { name: 'example.convert', arguments: input }, id)
  const begin = () => {
    turn.start()
    turn.finish()
  }
  return { registry, turn, rpc, list, call, begin, replies }
}
test('默认目录仅含设备状态，返回值只含实际连接和音频参数', () => {
  const { rpc, replies, list, turn } = setup()
  rpc('initialize')
  assert.equal(replies.at(-1)?.result?.protocolVersion, '2024-11-05')
  assert.deepEqual(list(), ['self.get_device_status'])
  rpc('tools/call', { name: deviceStatus.name })
  assert.deepEqual(JSON.parse(replies.at(-1)!.result!.content![0].text), {
    connected: true,
    audio: { sampleRate: 24000, frameMs: 60 },
  })
  rpc('tools/call', { name: deviceStatus.name, arguments: { debug: true } })
  assert.equal(replies.at(-1)?.error?.code, -32602)
  const meta = {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientCapabilities': {},
  }
  rpc('server/discover', { _meta: meta })
  assert.equal(replies.at(-1)?.result?.resultType, 'complete')
  rpc('tools/list', { _meta: meta })
  assert.deepEqual(replies.at(-1)?.result?.tools, [deviceStatus])
  turn.dispose()
})
test('独立插件注册和卸载，拒绝重名、内置命名空间和不受支持的参数结构', () => {
  const { registry, list } = setup()
  const tool = definition()
  const api: XiaozhiMcp = registry.api
  const remove = api.registerTool(tool, () => 'ok')
  for (const invalid of [
    deviceStatus,
    tool,
    { ...tool, name: 'bad name' },
    { ...tool, name: 'example.bad', inputSchema: { ...tool.inputSchema, required: ['missing'] } },
    { ...tool, name: 'example.bad', inputSchema: { ...tool.inputSchema, additionalProperties: true } },
  ]) {
    assert.throws(() => api.registerTool(invalid as McpTool, () => 'bad'))
  }
  tool.name = 'changed'
  assert.deepEqual(list(), [deviceStatus.name, 'example.convert'])
  remove()
  assert.deepEqual(list(), [deviceStatus.name])
  api.registerTool(definition(), () => 'new')
  remove()
  assert.equal(list()?.length, 2)
  assert.deepEqual(setup().list(), [deviceStatus.name])
})
test('仅已发现且处于本轮的合法调用可执行，回执由处理函数决定', async () => {
  const { registry, list, turn, begin, replies, call } = setup()
  let count = 0
  registry.api.registerTool(definition(), async (values) => {
    count++
    return String(values.amount) + values.unit
  })
  begin()
  call()
  assert.equal(count, 0)
  turn.abort()
  list()
  turn.detect('你好小智')
  call()
  turn.start()
  call()
  turn.finish()
  for (const value of [
    {},
    { ...args, amount: 1.2 },
    { ...args, unit: 'm' },
    { ...args, extra: true },
    { ...args, rounded: 1 },
    [],
    null,
  ])
    call(value)
  assert.equal(count, 0)
  const before = replies.length
  call(args, 1000)
  assert.equal(replies.length, before)
  await flush()
  assert.equal(replies.at(-1)?.result?.content?.[0].text, '2cm')
  call()
  begin()
  call(args, 1000)
  turn.receive({ type: 'tts', state: 'stop' })
  call()
  assert.equal(count, 1)
  turn.dispose()
})
for (const reason of ['卸载', '中断', '断开', '下一轮', '关闭宿主', '服务端取消', '超时']) {
  test(reason + '会通知处理函数并丢弃迟到结果', async (t) => {
    if (reason === '超时') t.mock.timers.enable({ apis: ['setTimeout'] })
    const host = new AbortController()
    const { registry, turn, begin, list, call, replies } = setup(new McpRegistry(host.signal))
    let signal: AbortSignal | undefined
    let complete!: (value: string) => void
    const remove = registry.api.registerTool(definition(), (_, ctx) => {
      signal = ctx.signal
      return new Promise((resolve) => {
        complete = resolve
      })
    })
    list()
    begin()
    call(args, 500)
    assert.equal(signal?.aborted, false)
    if (reason === '卸载') remove()
    else if (reason === '中断') turn.abort()
    else if (reason === '下一轮') turn.start()
    else if (reason === '断开') turn.dispose()
    else if (reason === '服务端取消')
      turn.receive({
        type: 'mcp',
        payload: { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 500 } },
      })
    else if (reason === '超时') t.mock.timers.tick(5000)
    else host.abort()
    assert.ok(signal?.aborted)
    complete('late')
    await flush()
    assert.equal(replies.length, reason === '断开' ? 1 : 2)
    assert.ok(!JSON.stringify(replies).includes('late'))
    turn.dispose()
  })
}
test('同名工具重新注册后需重新发现，异常详情留在本机', async () => {
  const { registry, list, begin, call, replies } = setup()
  const dispose = registry.api.registerTool(definition(), () => 'old')
  list()
  dispose()
  let called = 0
  registry.api.registerTool(definition(), () => {
    called++
    throw Error('local path')
  })
  begin()
  call()
  assert.equal(called, 0)
  list()
  call()
  await flush()
  assert.equal(called, 1)
  assert.equal(replies.at(-1)?.result?.isError, true)
  assert.ok(!JSON.stringify(replies).includes('local path'))
})
test('DSH 宿主公开插件注册接口，释放后拒绝注册', () => {
  let mcp!: XiaozhiMcp
  let release!: () => void
  apply({
    provide(name, service) {
      assert.equal(name, 'xiaozhiClient')
      mcp = service.mcp
    },
    effect(init) {
      release = init()
    },
    get() {
      return undefined
    },
    connection: { fetch: { register: () => async () => {} } },
  })
  const dispose = mcp.registerTool(definition(), () => 'ok')
  dispose()
  release()
  assert.throws(() => mcp.registerTool(definition(), () => 'ok'))
})
