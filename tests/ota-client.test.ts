// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createOtaClient } from '../src/ota-client.ts'
import { CHECK_BINDING, GET_CODE, SHOW_CODE_ONCE, VERIFY_ONCE } from '../src/activation-contract.ts'
import { OTA_CHANNEL, OTA_ACTION, OTA_CONFIRM, OTA_LAST } from '../src/official-contract.ts'

test('基础插件独立处理缓存、按次查询、取码和查绑定，保留前导零并剔除额外字段', async () => {
  const lifetime = new AbortController(),
    signal = new AbortController().signal
  const requests: string[][] = []
  const report = {
    checkedAt: '2026-12-28T00:00:00.000Z',
    elapsedMs: 10,
    httpStatus: 200,
    state: 'configured',
    config: { activation: 'none', mqtt: 'absent', websocket: 'wss', firmware: 'absent', serverTime: true },
  }
  let value: unknown = null
  const channel = createOtaClient(lifetime.signal, async (path, options) => {
    assert.equal(options.method, 'POST')
    assert.equal(options.credentials, 'same-origin')
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.body, undefined)
    assert.ok(options.signal)
    requests.push([path, new Headers(options.headers).get('x-xiaozhi-ota')!])
    return Response.json(value)
  })
  assert.equal(requests.length, 0)
  assert.equal(await channel.last(signal), null)
  value = { ...report, config: { ...report.config, token: 'hidden' }, raw: 'hidden' }
  assert.deepEqual(await channel.check(signal), report)
  value = { state: 'code', code: '001245', challenge: 'hidden' }
  assert.deepEqual(await channel.activation(GET_CODE, signal), { state: 'code', code: '001245' })
  assert.deepEqual(await channel.activation(CHECK_BINDING, signal), { state: 'failed', reason: 'format' })
  value = { state: 'bound', device: 'hidden' }
  assert.deepEqual(await channel.activation(CHECK_BINDING, signal), { state: 'bound' })
  await assert.rejects(channel.activation('invalid' as typeof GET_CODE, signal))
  lifetime.abort()
  await assert.rejects(channel.last(signal), { name: 'AbortError' })
  assert.deepEqual(
    requests,
    [
      [OTA_LAST, OTA_LAST],
      [OTA_ACTION, OTA_CONFIRM],
      [GET_CODE, SHOW_CODE_ONCE],
      [CHECK_BINDING, VERIFY_ONCE],
      [CHECK_BINDING, VERIFY_ONCE],
    ].map(([action, key]) => ['.' + OTA_CHANNEL + '/' + action, key]),
  )
})

test('取消、卸载后迟到的设备码与异常 OTA 结果都不会进入界面', async () => {
  for (const abort of ['request', 'lifetime']) {
    const lifetime = new AbortController(),
      op = new AbortController()
    const api = createOtaClient(lifetime.signal, async () => {
      if (abort === 'request') op.abort()
      else lifetime.abort()
      return Response.json({ state: 'code', code: '123456' })
    })
    await assert.rejects(api.activation(GET_CODE, op.signal), { name: 'AbortError' })
  }
  const lifetime = new AbortController(),
    signal = new AbortController().signal
  for (const invalid of [null, { state: 'configured' }, ['token'], { checkedAt: 'unknown' }]) {
    const api = createOtaClient(lifetime.signal, async () => Response.json(invalid))
    await assert.rejects(api.check(signal))
  }
  const failed = createOtaClient(lifetime.signal, async () => new Response('not a code', { status: 503 }))
  await assert.rejects(failed.activation(GET_CODE, signal), /设备接口/)
})
