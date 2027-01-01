// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import manifest from '../package.json' with { type: 'json' }
import { compare, indexURL, latest, repository, updateTag, updatePath } from '../src/updates/catalog.ts'
import { updateHandler } from '../src/updates/host.ts'
import { createUpdates, type UpdateState } from '../src/updates/client.ts'

const commit = '1234567890abcdef1234567890abcdef12345678'
const item = { version: '2.10.0', commit }
const row = (version: string) => ({ version, source: { type: 'git', url: repository, commit } })
const index = (...versions: unknown[]) => ({ format: 1, plugins: [{ name: manifest.name, versions }] })
const request = (data: object = { op: 'check' }, site = 'same-origin') =>
  new Request('http://localhost' + updatePath, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'x-xiaozhi-voice': updateTag, 'content-type': 'application/json', 'sec-fetch-site': site },
  })
test('only this package, stable semver and a pinned Git repository root are eligible', () => {
  assert.ok(compare('0.6.10', '0.6.9') > 0)
  assert.ok(compare('1.0.0', '0.99.0') > 0)
  assert.equal(compare('0.6.1', '0.6.1'), 0)
  const source = row('9.0.0').source
  assert.deepEqual(
    latest(
      index(
        row('2.9.1'),
        row('2.10.0'),
        row('2.12.0-beta.1'),
        row('02.12.0'),
        ...[{ path: 'other' }, { url: 'https://example.org' }, { type: 'npm' }, { commit: 'main' }].map(
          (extra) => ({ version: '9.0.0', source: { ...source, ...extra } }),
        ),
      ),
    ),
    item,
  )
  assert.equal(latest({ format: 1, plugins: [{ name: 'other', versions: [row('2.10.0')] }] }), undefined)
})
test('host only issues a fixed anonymous GET, ignores cross-site requests and merges checks', async () => {
  let calls = 0
  const life = new AbortController()
  const handler = updateHandler(
    life.signal,
    async (url, init) => {
      calls++
      assert.equal(url, indexURL)
      assert.equal(init?.credentials, 'omit')
      assert.equal(init?.redirect, 'error')
      assert.equal(init?.body, undefined)
      assert.equal(init?.headers, undefined)
      await flush()
      return Response.json(index(row(item.version)))
    },
    true,
  )
  assert.equal((await handler(request({ op: 'check', url: 'https://other.example' }))).status, 403)
  assert.equal((await handler(request({ op: 'check' }, 'cross-site'))).status, 403)
  assert.deepEqual(await (await handler(request({ op: 'preferences' }))).json(), {
    ok: true,
    installed: true,
  })
  assert.equal(calls, 0)
  const results = await Promise.all([handler(request()), handler(request())])
  for (const res of results) assert.deepEqual(await res.json(), { ok: true, release: item })
  await handler(request())
  assert.equal(calls, 1)
  life.abort()
  assert.equal((await handler(request())).status, 403)
})
test('reject oversized, invalid and unavailable indexes without exposing response details', async () => {
  for (const body of [
    new Response('private', { status: 503 }),
    new Response('private'),
    new Response(' '.repeat(270000) + JSON.stringify(index(row('2.10.0')))),
  ]) {
    const route = updateHandler(new AbortController().signal, async () => body)
    assert.deepEqual(await (await route(request())).json(), { ok: false })
  }
})
const day = 86400000
function fake() {
  const entries = new Map<string, string>()
  const store = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, v: string) => {
      entries.set(key, v)
    },
  }
  const ops: string[] = []
  let state: Readonly<UpdateState>
  let fail = false
  function create(installed = true) {
    const life = new AbortController()
    const client = createUpdates(
      life.signal,
      undefined,
      async (op) => {
        ops.push(op)
        if (fail) throw Error('offline')
        return op === 'preferences' ? { ok: true, installed } : { ok: true, release: item }
      },
      store,
    )
    client.subscribe((s) => {
      state = s
    })
    return { client, life }
  }
  return {
    create,
    ops,
    state: () => state,
    offline: () => {
      fail = true
    },
  }
}
test('installed builds check after startup, persist the daily interval, and stop on dispose', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: day * 3 })
  const f = fake()
  const a = f.create()
  t.mock.timers.tick(4999)
  assert.deepEqual(f.ops, [])
  t.mock.timers.tick(1)
  await flush()
  t.mock.timers.tick(1)
  await flush()
  assert.deepEqual(f.ops, ['preferences', 'check'])
  assert.ok(f.state().newer)
  a.life.abort()
  const b = f.create()
  assert.equal(f.state().latest?.version, item.version)
  t.mock.timers.tick(5000)
  await flush()
  t.mock.timers.tick(day - 5001)
  assert.deepEqual(f.ops, ['preferences', 'check', 'preferences'])
  t.mock.timers.tick(1)
  await flush()
  assert.equal(f.ops.filter((o) => o === 'check').length, 2)
  b.life.abort()
  t.mock.timers.tick(day * 3)
  assert.equal(f.ops.length, 4)
})
test('development and opt-out suppress background requests, manual errors keep the last version', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: day })
  const f = fake()
  const a = f.create(false)
  t.mock.timers.tick(5000)
  await flush()
  t.mock.timers.tick(day)
  assert.deepEqual(f.ops, ['preferences'])
  await Promise.all([a.client.check(), a.client.check()])
  assert.deepEqual(f.ops, ['preferences', 'check'])
  a.client.enable(false)
  a.life.abort()
  const b = f.create()
  t.mock.timers.tick(day * 2)
  await flush()
  assert.deepEqual(f.ops, ['preferences', 'check'])
  f.offline()
  await b.client.check()
  assert.ok(f.state().failed)
  assert.equal(f.state().latest?.version, item.version)
  b.life.abort()
})
