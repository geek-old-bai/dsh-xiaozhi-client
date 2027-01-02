// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { clientVersion, voiceRevision } from '../src/voice-contract.ts'
import { checkVoiceRoutes } from '../src/voice-client.ts'
import { WINDOW_PATH, type HostWindow } from '../src/window-contract.ts'
import { createWindowHandler } from '../src/window-host.ts'

function fixture(t: TestContext, platform: string, state?: HostWindow, url = 'dsh-app://app/') {
  const lifetime = new AbortController()
  t.after(() => lifetime.abort())
  const page = {}
  for (const [key, value] of Object.entries({
    window: Object.assign(page, { top: page }),
    location: new URL(url),
    navigator: { platform },
  })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const handle = createWindowHandler(lifetime.signal, () =>
    state ? { read: async () => state, close() {} } : undefined,
  )
  const ops: string[] = []
  const options = { denyState: false, stale: false }
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    const request = new Request(new URL(path, url), init)
    const { op } = JSON.parse(String(init.body))
    if (path === '.' + WINDOW_PATH) {
      ops.push(op)
      if (op === 'state' && options.denyState) return new Response('private', { status: 403 })
      if (!options.stale) return handle(request)
    }
    assert.equal(op, 'probe')
    return Response.json({
      ok: true,
      channel: request.headers.get('x-xiaozhi-voice'),
      revision: voiceRevision,
      version: options.stale && path === '.' + WINDOW_PATH ? '0.0.0' : clientVersion,
    })
  })
  return {
    signal: lifetime.signal,
    ops,
    options,
    run: () => checkVoiceRoutes(lifetime.signal, { desktopState: true }),
  }
}

for (const [platform, state] of [['MacIntel', 'shown'], ['Win32', 'front']] as const) {
  test(platform + ' self-test verifies a real desktop state only when requested', async (t) => {
    const { signal, ops, run } = fixture(t, platform, state)
    const probe = await checkVoiceRoutes(signal)
    assert.ok(probe.ok)
    assert.doesNotMatch(probe.message, /已核实/)
    assert.deepEqual(ops, ['probe'])
    const result = await run()
    assert.ok(result.ok)
    assert.match(result.message, /已核实桌面/)
    assert.deepEqual(ops, ['probe', 'probe', 'state'])
  })
}

for (const state of [undefined, 'unknown', 'locked', 'suspended', 'hidden', 'minimized'] as const) {
  test('a registered route cannot mask an unavailable desktop: ' + state, async (t) => {
    const { run, ops } = fixture(t, 'MacIntel', state)
    const result = await run()
    assert.equal(result.ok, false)
    assert.match(result.message, state ? /重新自检/ : /宿主未能启动/)
    assert.deepEqual(ops, ['probe', 'state'])
  })
}

test('version mismatch and access denial are distinguished without exposing host response text', async (t) => {
  const { run, ops, options } = fixture(t, 'Win32', 'front')
  options.stale = true
  assert.match((await run()).message, /其他版本/)
  assert.deepEqual(ops, ['probe'])
  options.stale = false
  options.denyState = true
  const result = await run()
  assert.equal(result.ok, false)
  assert.match(result.message, /403/)
  assert.doesNotMatch(result.message, /private/)
  assert.deepEqual(ops, ['probe', 'probe', 'state'])
})

test('web self-test does not poll a desktop monitor', async (t) => {
  const { run, ops } = fixture(t, 'MacIntel', undefined, 'http://localhost:3000/')
  const result = await run()
  assert.ok(result.ok)
  assert.doesNotMatch(result.message, /桌面|窗口/)
  assert.deepEqual(ops, [])
})
