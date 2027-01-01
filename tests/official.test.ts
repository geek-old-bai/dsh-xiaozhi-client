// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import https from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { loadIdentity, localAddress, newIdentity } from '../src/device/bootstrap.ts'
import {
  lastOfficial,
  officialPacket,
  projectConfig,
  queryOfficial,
  readOfficialBody,
  responseFailure,
} from '../src/official.ts'
import {
  OFFICIAL_OTA,
  officialState,
  OTA_ACTION,
  OTA_CHANNEL,
  OTA_CONFIRM,
  OTA_LAST,
  safeReport,
  type OfficialResult,
} from '../src/official-contract.ts'
import { createOtaHandler } from '../src/index.ts'

const fixture = {
  activation: { code: 'TEST-PIN', challenge: 'TEST-CHALLENGE', message: 'TEST-MESSAGE' },
  mqtt: { endpoint: 'mqtt.example.invalid', username: 'TEST-USER', password: 'TEST-PASS' },
  websocket: { url: 'wss://example.invalid/v1?token=TEST-QUERY', token: 'TEST-TOKEN' },
  server_time: { timestamp: 1767225600000 },
  firmware: { version: 'test-build', url: 'https://example.invalid/TEST-FW' },
}
const projected = {
  activation: 'code',
  mqtt: 'available',
  websocket: 'wss',
  firmware: 'offered',
  serverTime: true,
} as const
const receipt: OfficialResult = {
  checkedAt: '2026-01-01T00:00:00.000Z',
  elapsedMs: 12,
  httpStatus: 200,
  state: 'activation-required',
  config: projected,
}

test('官方配置查询只使用软件设备标识，指定本机 OTA 的限制保持不变', () => {
  const id = newIdentity()
  const { body, headers } = officialPacket(id)
  assert.equal(OFFICIAL_OTA, 'https://api.tenclass.net/xiaozhi/ota/')
  assert.throws(() => localAddress(OFFICIAL_OTA, 'ota'))
  assert.throws(() => localAddress('wss://example.invalid/xiaozhi/v1/', 'ws'))
  assert.equal(headers['Device-Id'], body.mac_address)
  assert.equal(body.board.mac, id.deviceId)
  assert.equal(headers['Client-Id'], body.uuid)
  assert.equal(body.uuid, id.clientId)
  assert.equal(headers['Activation-Version'], '1')
  assert.equal(body.application.name, 'xiaozhi-desktop')
  assert.equal(body.board.type, 'xiaozhi-desktop')
  assert.equal(body.board.name, body.application.name)
  assert.equal(headers['User-Agent'], body.application.name + '/' + body.application.version)
  assert.ok(Object.values(body.protocol.features).every((f) => !f))
  assert.doesNotMatch(
    JSON.stringify({ body, headers }),
    /authorization|cookie|ssid|serial|token|password|dsh|recording|transcript|drawing|local_ip/i,
  )
  assert.throws(() => officialPacket({ ...id, deviceId: '00:11:22:33:44:55' }))
})

test('包含激活码和通信地址的回包始终标为待激活，只保留状态', () => {
  assert.deepEqual(projectConfig(fixture), projected)
  assert.equal(officialState(projected), 'activation-required')
  assert.equal(projectConfig({ activation: { code: 123456 } })?.activation, 'code')
  assert.equal(projectConfig({ activation: { challenge: 'unit' } })?.activation, 'challenge')
  assert.equal(projectConfig({ activation: { message: 'unit' } })?.activation, 'required')
  assert.equal(
    officialState(projectConfig({ websocket: { url: 'wss://example.invalid/' } })!),
    'configured',
  )
  assert.equal(officialState(projectConfig({ server_time: { timestamp: 10 } })!), 'configuration-only')
  assert.equal(projectConfig({ firmware: { version: '1.0', url: '' } })?.firmware, 'no-download')
  assert.equal(projectConfig({ websocket: { url: 'wss://name:key@example.invalid/' } }), undefined)
  for (const payload of [
    undefined,
    null,
    [],
    {},
    'ok',
    { status: 'success' },
    { websocket: { url: 'file:///tmp/x' } },
    { mqtt: { password: 'input' } },
  ])
    assert.equal(projectConfig(payload), undefined)
})

test('界面和缓存按允许字段重新生成报告，拒绝冲突状态和未知错误', () => {
  assert.deepEqual(
    safeReport({ ...receipt, raw: fixture, config: { ...projected, token: 'TEST-TOKEN' } }),
    receipt,
  )
  for (const record of [
    null,
    '',
    {},
    { ...receipt, state: 'configured' },
    { ...receipt, httpStatus: 401 },
    { ...receipt, elapsedMs: -1 },
    { ...receipt, checkedAt: 'recently' },
    { ...receipt, config: { ...projected, activation: 'TEST-PIN' } },
    { ...receipt, state: 'failed', reason: '__proto__' },
  ]) {
    assert.equal(safeReport(record), undefined)
  }
  const failed = {
    checkedAt: receipt.checkedAt,
    elapsedMs: 4,
    httpStatus: 429,
    state: 'failed',
    reason: 'rate',
  }
  assert.deepEqual(safeReport({ ...failed, detail: fixture }), failed)
})

test('官方 OTA 拒绝跳转、错误页、无效报文与超过 64 KiB 的响应', async () => {
  assert.equal(responseFailure(200), undefined)
  for (const n of [301, 302, 307, 308]) assert.equal(responseFailure(n), 'redirect')
  assert.equal(responseFailure(429), 'rate')
  for (const n of [204, 400, 403, 500]) assert.equal(responseFailure(n), 'refused')
  const chunks = (...s: string[]) => Readable.from(s.map((x) => Buffer.from(x)))
  const data = JSON.stringify(fixture)
  assert.deepEqual(
    await readOfficialBody(
      chunks('\uFEFF', data.slice(0, 40), data.slice(40)),
      'application/json; charset=utf-8',
    ),
    projected,
  )
  await assert.rejects(readOfficialBody(chunks(data), 'text/html'), { reason: 'format' })
  await assert.rejects(readOfficialBody(chunks('{bad json'), 'application/json'), { reason: 'format' })
  await assert.rejects(readOfficialBody(chunks('{"status":"OK"}'), 'application/json'), {
    reason: 'format',
  })
  await assert.rejects(readOfficialBody(chunks(' '.repeat(65536), data), 'application/json'), {
    reason: 'size',
  })
})

test('完整查询仅发一次 HTTPS POST，缓存与面板中没有令牌、激活码或地址', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'xiaozhi-ota-unit-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const id = loadIdentity(home)
  const packet = officialPacket(id)
  let status = 200
  const sent: { url: string; options: https.RequestOptions; body: Buffer }[] = []
  // Stub the HTTPS transport before exercising the full user-confirmed plugin path.
  t.mock.method(
    https,
    'request',
    (url: string, options: https.RequestOptions, reply: (response: Readable) => void) => {
      const socket = new EventEmitter()
      return Object.assign(socket, {
        end(body: Buffer) {
          sent.push({ url, options, body })
          const response = Readable.from([Buffer.from(JSON.stringify(fixture))])
          reply(
            Object.assign(response, {
              statusCode: status,
              headers: { 'content-type': 'application/json', location: 'https://example.invalid/' },
            }),
          )
        },
      })
    },
  )
  const owner = new AbortController()
  const handler = createOtaHandler(
    owner.signal,
    (signal) => queryOfficial(signal, home),
    () => lastOfficial(home),
  )
  const initial = await handler(call(OTA_LAST, OTA_LAST))
  assert.equal(await initial.json(), null)
  assert.equal(sent.length, 0)
  const result = await (await handler(call())).json()
  assert.equal(sent.length, 1)
  const [{ url, options, body }] = sent
  assert.equal(url, OFFICIAL_OTA)
  assert.equal(options.method, 'POST')
  assert.equal(options.rejectUnauthorized, true)
  assert.equal(options.minVersion, 'TLSv1.2')
  assert.equal(options.agent, false)
  assert.deepEqual(options.headers, { ...packet.headers, 'Content-Length': body.length })
  assert.deepEqual(JSON.parse(body.toString()), packet.body)
  assert.deepEqual(result.config, projected)
  assert.equal(result.state, 'activation-required')
  assert.deepEqual(result, lastOfficial(home))
  assert.equal((await (await handler(call())).json()).reason, 'busy')
  assert.deepEqual(await (await handler(call(OTA_LAST, OTA_LAST))).json(), result)
  assert.equal(sent.length, 1)
  assert.deepEqual(readdirSync(home).sort(), ['last-check.json', 'simulated-device.json'])
  const cache = join(home, 'last-check.json')
  const text = readFileSync(cache, 'utf8')
  assert.doesNotMatch(text, /TEST-|example\.invalid|test-build/)
  assert.ok(!text.includes(id.clientId) && !text.includes(id.deviceId))
  assert.deepEqual(loadIdentity(home), id)
  await queryOfficial(AbortSignal.abort(), home)
  assert.equal(sent.length, 1)
  assert.equal(readFileSync(cache, 'utf8'), text)
  status = 302
  const redirected = await queryOfficial(owner.signal, home)
  assert.equal(redirected.state, 'failed')
  assert.equal(redirected.reason, 'redirect')
  assert.equal(sent.length, 2)
  assert.equal(sent[1].url, OFFICIAL_OTA)
  assert.deepEqual(sent[1].body, body)
  writeFileSync(cache, 'oops')
  assert.equal(lastOfficial(home), null)
  writeFileSync(cache, ' '.repeat(2049) + JSON.stringify(receipt))
  assert.equal(lastOfficial(home), null)
  writeFileSync(join(home, 'simulated-device.json'), '{}')
  const failed = await queryOfficial(owner.signal, home)
  assert.equal(failed.state, 'failed')
  assert.equal(failed.reason, 'identity')
  assert.equal(sent.length, 2)
})

function call(action = OTA_ACTION, confirm = OTA_CONFIRM, options: RequestInit = {}) {
  return new Request('http://127.0.0.1:3333' + OTA_CHANNEL + '/' + action, {
    method: 'POST',
    headers: { 'x-xiaozhi-ota': confirm },
    ...options,
  })
}

test('DSH 打开记录不触发外网，拒绝缺少确认、跨站请求和自定义载荷', async () => {
  let queries = 0
  const lifetime = new AbortController()
  const handler = createOtaHandler(
    lifetime.signal,
    async () => {
      queries++
      return receipt
    },
    () => receipt,
  )
  const cached = await handler(call(OTA_LAST, OTA_LAST))
  assert.equal(cached.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await cached.json(), receipt)
  for (const req of [
    call(OTA_LAST),
    call(OTA_ACTION, ''),
    call('activate'),
    call(OTA_ACTION + '?host=example.invalid'),
    call(OTA_ACTION, OTA_CONFIRM, { method: 'GET' }),
    call(OTA_ACTION, OTA_CONFIRM, { body: '{"url":"https://example.invalid"}' }),
    call(OTA_ACTION, OTA_CONFIRM, {
      headers: { 'x-xiaozhi-ota': OTA_CONFIRM, 'sec-fetch-site': 'cross-site' },
    }),
    call(OTA_ACTION, OTA_CONFIRM, { signal: AbortSignal.abort() }),
  ])
    assert.equal((await handler(req)).status, 403)
  lifetime.abort()
  assert.equal((await handler(call())).status, 403)
  assert.equal(queries, 0)
})

test('并发、重复点击只允许一次查询，关闭请求或卸载插件可中止', async () => {
  for (const stop of ['request', 'plugin']) {
    const session = new AbortController(),
      request = new AbortController()
    let notify!: (signal: AbortSignal) => void
    const started = new Promise<AbortSignal>((resolve) => {
      notify = resolve
    })
    let count = 0
    const handler = createOtaHandler(session.signal, (signal) => {
      count++
      notify(signal)
      return new Promise<OfficialResult>((resolve) =>
        signal.addEventListener('abort', () => resolve(receipt), { once: true }),
      )
    })
    const work = handler(call(OTA_ACTION, OTA_CONFIRM, { signal: request.signal }))
    const signal = await started
    assert.equal((await (await handler(call())).json()).reason, 'busy')
    if (stop === 'plugin') session.abort()
    else request.abort()
    assert.equal((await work).status, 403)
    assert.ok(signal.aborted)
    assert.equal(count, 1)
  }
})
