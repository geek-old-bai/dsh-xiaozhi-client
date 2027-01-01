// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isBuiltin } from 'node:module'
import pkg from '../package.json' with { type: 'json' }
import type { ClientHost } from '../src/index.ts'

const root = new URL('../', import.meta.url)
const require = createRequire(import.meta.url)
const worker = 'dist/client.speech' + pkg.version.replaceAll('.', '') + '.js'
assert.ok(pkg.files.includes(worker), '分发清单缺少当前语音模块')
for (const file of pkg.files) assert.ok(existsSync(new URL(file, root)), '找不到 ' + file)
for (const name of Object.keys(pkg.dependencies)) require.resolve(name)

// A full development install can hide an undeclared runtime dependency.
for (const file of ['dist/index.js', 'dist/native-inference.js']) {
  const code = readFileSync(new URL(file, root), 'utf8')
  for (const [, name] of code.matchAll(
    /(?:^import\s+[^;\n]+?\sfrom\s+|(?:\brequire\w*|createRequire\(import\.meta\.url\))\(\s*)["']([^"']+)["']/gm,
  )) {
    if (isBuiltin(name) || name.startsWith('.')) continue
    const key = name
      .split('/')
      .slice(0, name.startsWith('@') ? 2 : 1)
      .join('/')
    assert.ok(Object.hasOwn(pkg.dependencies, key), '缺少运行依赖 ' + key)
  }
}
const host: typeof import('../src/index.ts') = await import(new URL('dist/index.js', root).href)
const routes = new Map<string, (request: Request) => Promise<Response>>()
const release: (() => void)[] = []
let ready = false
const ctx: ClientHost = {
  effect(init) {
    release.push(init())
  },
  get: () => undefined,
  connection: {
    fetch: {
      register(route) {
        routes.set(route.path, route.fetch)
        return async () => {
          routes.delete(route.path)
        }
      },
    },
  },
  provide(name, service) {
    assert.equal(name, 'xiaozhiClient')
    assert.equal(service.version, pkg.version)
    const tool = {
      name: 'probe.echo',
      description: '离线检查注册与注销',
      inputSchema: { type: 'object' as const, properties: {} },
    }
    const remove = service.mcp.registerTool(tool, () => 'ok')
    assert.throws(() => service.mcp.registerTool(tool, () => 'duplicate'))
    remove()
    service.mcp.registerTool(tool, () => 'ok')()
    ready = true
  },
}
try {
  host.apply(ctx)
  assert.ok(ready)
  for (const [path, tag] of [
    ['voice-device', 'xiaozhi-device-v1'],
    ['local-speech', 'windows-speech-v1'],
    ['offline-model', 'xiaozhi-model-probe-v1'],
    ['call-window', 'xiaozhi-window-v1'],
  ]) {
    const route = '/api/dsh-xiaozhi-client/' + path
    const handle = routes.get(route)
    assert.ok(handle, route)
    const response = await handle(
      new Request('http://localhost' + route, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-xiaozhi-voice': tag },
        body: JSON.stringify({ op: 'probe' }),
      }),
    )
    const result = await response.json()
    assert.ok(response.ok && result.ok && result.version === pkg.version && result.channel === tag, path)
  }
  console.log('PASS ' + pkg.name + ' ' + pkg.version + ' · 4/4 本地接口通过')
} finally {
  for (const stop of release.reverse()) stop()
}
