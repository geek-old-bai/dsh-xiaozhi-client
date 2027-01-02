// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test from 'node:test'
import { watchMacConsole } from '../src/mac-call-watch.ts'
import { CallWindow } from '../src/call-window.ts'
import type { HostWindow } from '../src/window-contract.ts'

const flush = () => new Promise<void>((resolve) => setImmediate(resolve))

test('a brief Mac helper restart pauses capture and requires two agreeing fresh checks', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const life = new AbortController()
  const log: (string | boolean)[] = []
  let reply!: (result: HostWindow | { state: 'shown'; continuity: string }) => void
  const surface = new CallWindow(
    () =>
      new Promise((resolve) => {
        reply = resolve
      }),
  )
  surface.bind(
    life.signal,
    (mute) => log.push(mute),
    (reason) => log.push(reason),
  )
  reply({ state: 'shown', continuity: 'a'.repeat(36) })
  await flush()
  reply('unknown')
  await flush()
  t.mock.timers.tick(900)
  await flush()
  const restored = { state: 'shown', continuity: 'b'.repeat(36) } as const
  reply(restored)
  await flush()
  assert.ok(surface.retained && !surface.verified)
  reply(restored)
  await flush()
  assert.ok(surface.verified)
  assert.deepEqual(log, [true, false, true, false])
  life.abort()
})

test('the macOS host continues sampling when a Space hides the renderer and remembers a transient lock', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  let current: HostWindow = 'shown'
  let reads = 0
  let closes = 0
  const host = watchMacConsole({
    async read() {
      reads++
      return current
    },
    close() {
      closes++
    },
  })
  assert.equal(await host.read(), 'shown')
  const first = host.continuity
  assert.ok(first)
  for (let i = 0; i < 12; i++) {
    t.mock.timers.tick(500)
    await flush()
  }
  assert.equal(reads, 13)
  assert.equal(host.continuity, first)
  current = 'locked'
  t.mock.timers.tick(500)
  await flush()
  current = 'shown'
  t.mock.timers.tick(500)
  await flush()
  assert.equal(await host.read(), 'locked')
  assert.notEqual(host.continuity, first)
  assert.equal(await host.read(), 'shown')
  host.close()
  assert.equal(closes, 1)
  const before = reads
  t.mock.timers.tick(10000)
  await flush()
  assert.equal(reads, before)
  assert.equal(host.continuity, undefined)
})

test('the macOS host never vouches for time while it too was suspended or could not read the console', async () => {
  let clock = 10
  let state: HostWindow = 'shown'
  const host = watchMacConsole(
    {
      async read() {
        return state
      },
      close() {},
    },
    () => clock,
  )
  try {
    await host.read()
    const first = host.continuity
    clock += 5200
    await host.read()
    const second = host.continuity
    assert.ok(second && first && second !== first)
    state = 'unknown'
    assert.equal(await host.read(), 'unknown')
    assert.equal(host.continuity, undefined)
    state = 'suspended'
    assert.equal(await host.read(), 'suspended')
    assert.equal(host.continuity, undefined)
  } finally {
    host.close()
  }
})

for (const outcome of ['same', 'different', 'locked', 'suspended', 'no-proof'] as const) {
  test(
    'a late reply after a Spaces transition cannot enable audio without fresh host verification: ' +
      outcome,
    async () => {
      let now = 0
      const abort = new AbortController()
      type Sample = HostWindow | { state: 'shown'; continuity: string }
      const a = { state: 'shown', continuity: 'a'.repeat(36) } as const
      let respond!: (result: Sample) => void
      const log: (string | boolean)[] = []
      const surface = new CallWindow(
        () =>
          new Promise<Sample>((resolve) => {
            respond = resolve
          }),
        () => now,
      )
      surface.bind(
        abort.signal,
        (mute) => log.push(mute),
        (reason) => log.push(reason),
      )
      respond(a)
      await flush()
      assert.ok(surface.verified)
      surface.change(true)
      now += 5500
      respond(a)
      await flush()
      assert.equal(surface.verified, false)
      assert.equal(surface.retained, true)
      now += 210
      respond(
        outcome === 'same'
          ? a
          : outcome === 'different'
            ? { ...a, continuity: 'b'.repeat(36) }
            : outcome === 'no-proof'
              ? 'shown'
              : outcome,
      )
      await flush()
      if (outcome === 'same') {
        assert.ok(surface.verified && surface.retained)
        assert.deepEqual(log, [true, false, true, false])
      } else {
        assert.ok(!surface.verified && !surface.retained)
        assert.deepEqual(log, [true, false, true, outcome === 'locked' ? 'locked' : 'suspended'])
      }
      abort.abort()
    },
  )
}
