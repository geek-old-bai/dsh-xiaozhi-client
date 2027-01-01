// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test from 'node:test'
import { DevicePort } from '../src/device/port.ts'
import { createDeviceHandler } from '../src/device/host.ts'
import { McpRegistry } from '../src/mcp/registry.ts'
import { taskReports } from '../src/reports/client.ts'
import { checkVoiceRoutes } from '../src/voice-client.ts'
import { clientVersion, voiceRevision } from '../src/voice-contract.ts'

const page = {}
Object.assign(page, { top: page })
Object.assign(globalThis, { window: page, location: new URL('dsh-app://app/index.html') })
const target = { kind: 'official' } as const
const status = {
  type: 'state',
  phase: 'ready',
  message: 'OK',
  format: { sampleRate: 24000, frameMs: 60 },
} as const

for (const mode of ['legacy', 'speech-only', 'new', 'denied', 'invalid', 'network', 'off'] as const) {
  test('device connect: ' + mode, async (t) => {
    const life = new AbortController()
    const ops: Record<string, unknown>[] = []
    let dials = 0
    const host = createDeviceHandler(
      life.signal,
      () => ({
        status,
        connect: async () => {
          dials++
          return status
        },
        disconnect() {},
        turn: {
          ...(mode === 'legacy' || mode === 'speech-only' ? {} : { text() {} }),
          start() {},
          finish() {},
          abort() {},
          audio() {},
        },
      }),
      () => ({ deviceId: 'fake', clientId: 'fake' }),
      { registry: new McpRegistry(), subscribe: () => () => {} },
    )
    const old = globalThis.fetch
    const off = taskReports.use(mode === 'off' ? 'off' : 'client')
    const port = new DevicePort(() => {})
    port.configureReports({ ready: () => false, playback: () => undefined, state: () => {} })
    t.after(async () => {
      await port.disconnect()
      life.abort()
      off()
      globalThis.fetch = old
    })
    globalThis.fetch = async (_, init) => {
      const data = JSON.parse(String(init!.body))
      ops.push(data)
      if (data.op === 'connect') {
        if (mode === 'network') throw Error('offline')
        if (mode === 'denied') return new Response(null, { status: 403 })
        if (
          mode === 'invalid' ||
          (mode === 'legacy' && Object.keys(data).some((k) => !['op', 'key', 'target'].includes(k)))
        )
          return new Response(null, { status: 400 })
      }
      return host(new Request('http://localhost/test', init))
    }
    const result = await port.connect(target)
    const connections = ops.filter((row) => row.op === 'connect')
    const success = ['legacy', 'speech-only', 'new', 'off'].includes(mode)
    assert.equal(result.ok, success)
    assert.equal(dials, success ? 1 : 0)
    assert.equal(connections.length, mode === 'legacy' || mode === 'invalid' ? 2 : 1)
    assert.equal(port.reporting, mode === 'new' || mode === 'speech-only')
    assert.equal(connections[0].reports, mode === 'off' ? undefined : true)
    if (mode === 'invalid') assert.match(result.message ?? '', /400 · connect/)
    if (mode === 'legacy') {
      assert.deepEqual(connections[1], { op: 'connect', key: connections[0].key, target })
      assert.match(port.takeReportNotice(), /未启用任务回执/)
      assert.equal(port.takeReportNotice(), '')
    }
    if (mode === 'speech-only' || mode === 'legacy') {
      assert.equal((await port.sendText('你好')).ok, false)
      assert.equal(
        ops.some((o) => o.op === 'text'),
        false,
      )
      assert.equal(
        ops.some((o) => o.op === 'reportsOff'),
        false,
      )
    }
    assert.ok(!ops.some((o) => ['listen', 'opus', 'report'].includes(String(o.op))))
  })
}

test('failed local probe names the failing stage without displaying sensitive response text', async (t) => {
  const old = globalThis.fetch
  t.after(() => {
    globalThis.fetch = old
  })
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('voice-device')) return new Response('private', { status: 400 })
    return Response.json({
      ok: true,
      channel: new Headers(init?.headers).get('x-xiaozhi-voice'),
      revision: voiceRevision,
      version: clientVersion,
    })
  }
  const result = await checkVoiceRoutes(new AbortController().signal)
  assert.equal(result.ok, false)
  assert.match(result.message, /400 · probe/)
  assert.doesNotMatch(result.message, /private|画作|Windows/)
})
