// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { greeting, acceptHello, DeviceTurn } from '../src/device/session.ts'
import { readConfig } from '../src/device/bootstrap.ts'
import { complete, type ModelServices } from '../src/companion/host.ts'
import { validTurn } from '../src/companion/contract.ts'
import pkg from '../package.json' with { type: 'json' }

test('本机 OTA 只接受同一回环主机和指定的端口', () => {
  const target = { ota: 'http://127.0.0.1:8003/xiaozhi/ota/' }
  const url = 'ws://127.0.0.1:8003/xiaozhi/v1/'
  assert.equal(readConfig({ websocket: { url, version: 1 } }, target).url, url)
  assert.throws(() => readConfig({ websocket: { url: url.replace('8003', '8004') } }, target))
  assert.throws(() => readConfig({ websocket: { url: url.replace('127.0.0.1', 'example.org') } }, target))
})

test('WebSocket 协商、文字唤醒、收音和打断顺序', () => {
  assert.equal(greeting().features.mcp, false)
  const hello = greeting(true)
  assert.equal(hello.features.mcp, true)
  const { id } = acceptHello({ ...hello, session_id: 'isolated' })
  const frames: (string | Uint8Array)[] = []
  const turn = new DeviceTurn(
    id,
    (frame) => frames.push(frame),
    () => {},
  )
  turn.detect('你好小智')
  assert.deepEqual(JSON.parse(String(frames[0])), {
    session_id: id,
    type: 'listen',
    state: 'detect',
    text: '你好小智',
  })
  assert.throws(() => turn.audio(new Uint8Array([1])))
  turn.start()
  turn.audio(new Uint8Array([1]))
  turn.finish()
  turn.abort()
  assert.equal(JSON.parse(String(frames.at(-1))).type, 'abort')
})

test('模型对话只接受文本，禁止模型代为执行任务', async () => {
  const draft = { op: 'turn', model: 'default', text: '你好', history: [] } as const
  const turn = { ...draft, history: [] }
  assert.ok(validTurn(turn))
  assert.equal(validTurn({ ...turn, extra: true }), false)
  const mock = (tool: boolean): ModelServices => ({
    current: () => ({ provider: 'local', model: 'test' }),
    llm: {
      listProviders: () => [],
      listModels: async () => [],
      resolveModelInfo: async () => ({}),
      async *stream(options) {
        assert.deepEqual(options.tools, [])
        if (tool)
          yield { type: 'block-end', block: { type: 'tool-call', name: 'untrusted_tool', arguments: '{}' } }
        yield { type: 'text-delta', text: '你好呀' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      },
    },
  })
  const signal = new AbortController().signal
  assert.equal((await complete(mock(false), turn, signal))?.text, '你好呀')
  assert.equal(await complete(mock(true), turn, signal), undefined)
})

test('打包后的前端可独立注册服务，默认未开麦', () => {
  let entry: { id: string; factory(r: object): { apply(ctx: object): void } } | undefined
  const window = {
    __ModuleLoader__: {
      load(value: typeof entry) {
        entry = value
      },
    },
  }
  runInNewContext(readFileSync('dist/client.js', 'utf8'), {
    window,
    AbortController,
    AbortSignal,
    TextEncoder,
    TextDecoder,
    URL,
    Uint8Array,
    setTimeout,
    clearTimeout,
    console,
  })
  assert.ok(entry)
  assert.equal(entry.id, pkg.name)
  let stop: (() => void) | undefined
  let seen = false
  entry.factory({}).apply({
    effect(init: () => () => void) {
      stop = init()
    },
    provide(name: string, value: import('../src/service.ts').XiaozhiService) {
      assert.equal(name, 'xiaozhiClient')
      assert.equal(value.version, pkg.version)
      value.observe((status) => {
        assert.equal(status.active, false)
        seen = true
      }, new AbortController().signal)
    },
  })
  assert.ok(seen)
  stop?.()
})

test('包名、宿主插件和语音分块的注册标识一致', () => {
  assert.equal(pkg.name, '@geek-old-bai/dsh-xiaozhi-client')
  const patch = readFileSync('cordis.patch.yml', 'utf8')
  assert.ok(patch.includes('id: geek-old-bai-xiaozhi-client\n'))
  assert.ok(patch.includes("name: '" + pkg.name + "'"))
  const chunk = 'client.speech' + pkg.version.replaceAll('.', '') + '.js'
  let loaded = false
  runInNewContext(readFileSync('dist/' + chunk, 'utf8'), {
    window: {
      __ModuleLoader__: {
        load(entry: { id: string; chunk: string }) {
          assert.equal(entry.id, pkg.name)
          assert.equal(entry.chunk, chunk)
          loaded = true
        },
      },
    },
  })
  assert.ok(loaded)
})

test('自有代码和生成文件均带许可声明，分发包不含模型权重', () => {
  const files = readdirSync('dist', { recursive: true, encoding: 'utf8' })
  assert.ok(files.every((f) => !f.endsWith('.onnx') && !f.endsWith('tokens.txt')))
  assert.ok(pkg.files.includes('dist/client.speech' + pkg.version.replaceAll('.', '') + '.js'))
  for (const folder of ['src', 'types', 'scripts', 'tests', 'dist']) {
    for (const path of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
      if (!/\.(ts|js|ps1)$/.test(path)) continue
      const header = readFileSync(folder + '/' + path, 'utf8').slice(0, 350)
      assert.ok(
        header.includes('MIT') && header.includes(pkg.homepage) && header.includes(pkg.author),
        path,
      )
    }
  }
})
