// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import https from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { newIdentity } from '../src/device/bootstrap.ts'
import { createActivationSession, lastOfficial, queryOfficial } from '../src/official.ts'
import { OTA_CHANNEL, OTA_LAST, OTA_CONFIRM, OFFICIAL_OTA } from '../src/official-contract.ts'
import {
  GET_CODE,
  CHECK_BINDING,
  SHOW_CODE_ONCE,
  VERIFY_ONCE,
  activationReply,
  sixDigits,
  XIAOZHI_CONSOLE,
} from '../src/activation-contract.ts'
import { createOtaHandler } from '../src/index.ts'

const example = '012345'
const config = {
  mqtt: { endpoint: 'example.invalid', password: 'SECRET-PASS' },
  websocket: { url: 'wss://example.invalid/', token: 'SECRET-TOKEN' },
}
const unbound = {
  ...config,
  activation: { code: example, challenge: 'SECRET-CHALLENGE', message: 'SECRET-MESSAGE' },
}
const next = () => new AbortController().signal

function setup(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'xiaozhi-binding-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const queue: { status: number; data: unknown }[] = []
  const sent: { url: string; headers: Record<string, string>; body: string }[] = []
  t.mock.method(
    https,
    'request',
    (url: string, options: https.RequestOptions, reply: (response: Readable) => void) => {
      const socket = new EventEmitter()
      return Object.assign(socket, {
        end(body: Buffer) {
          sent.push({ url, headers: options.headers as Record<string, string>, body: body.toString() })
          const item = queue.shift()
          if (!item) throw Error('Unexpected extra request')
          const response = Readable.from([Buffer.from(JSON.stringify(item.data))])
          reply(
            Object.assign(response, {
              statusCode: item.status,
              headers: { 'content-type': 'application/json' },
            }),
          )
        },
      })
    },
  )
  const send = (data: unknown, status = 200) => queue.push({ status, data })
  const session = createActivationSession(home)
  const code = () => session(GET_CODE, next())
  const check = () => session(CHECK_BINDING, next())
  return { home, sent, send, session, code, check }
}

test('激活码只接受六位数字，保留前导零，控制台链接固定且不带任何参数', () => {
  assert.equal(sixDigits(example), example)
  assert.equal(sixDigits(345678), '345678')
  for (const data of [
    'foo123456',
    ' 123456',
    '1234567',
    '4444',
    '六位激活码',
    '123456\n',
    56,
    0,
    1.2,
    -456789,
    {},
    null,
  ]) {
    assert.equal(sixDigits(data), undefined)
    assert.equal(activationReply({ state: 'code', code: data }), undefined)
  }
  assert.equal(activationReply({ state: 'failed', reason: 'constructor' }), undefined)
  assert.equal(activationReply({ state: 'garbage' }), undefined)
  assert.deepEqual(activationReply({ state: 'code', code: example, ...unbound }), {
    state: 'code',
    code: example,
  })
  assert.equal(XIAOZHI_CONSOLE, 'https://xiaozhi.me/console/')
})

test('已获取 challenge 才走 v1 状态接口，202 等待，200 后用同一身份刷新 OTA', async (t) => {
  const { home, sent, send, code, check } = setup(t)
  send(unbound)
  assert.deepEqual(await code(), { state: 'code', code: example })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, OFFICIAL_OTA)
  assert.equal(lastOfficial(home)?.state, 'activation-required')
  const last = () => readFileSync(join(home, 'last-check.json'), 'utf8')
  assert.doesNotMatch(last(), /012345|SECRET|example\.invalid/)
  send({ message: 'SECRET' }, 202)
  assert.deepEqual(await check(), { state: 'pending' })
  assert.equal(sent.length, 2)
  assert.equal(lastOfficial(home)?.state, 'activation-required')
  send({ device_id: 'SECRET-ID' })
  send(config)
  assert.deepEqual(await check(), { state: 'bound' })
  assert.deepEqual(
    sent.map((x) => x.url),
    [OFFICIAL_OTA, OFFICIAL_OTA + 'activate', OFFICIAL_OTA + 'activate', OFFICIAL_OTA],
  )
  for (const request of sent) {
    assert.equal(request.headers['Device-Id'], sent[0].headers['Device-Id'])
    assert.equal(request.headers['Client-Id'], sent[0].headers['Client-Id'])
    assert.equal(request.headers['Activation-Version'], '1')
    if (request.url.endsWith('/activate')) assert.equal(request.body, '{}')
    assert.doesNotMatch(request.body, /SECRET|activation|password|token/i)
  }
  assert.equal(lastOfficial(home)?.state, 'configured')
  assert.doesNotMatch(last(), /012345|SECRET|example\.invalid/)
  assert.deepEqual(readdirSync(home).sort(), ['last-check.json', 'simulated-device.json'])
})

test('没有 challenge 时只复查配置，已下发地址不能单独证明绑定成功', async (t) => {
  const { send, sent, code, check } = setup(t)
  send({ ...config, activation: { code: example } })
  assert.deepEqual(await code(), { state: 'code', code: example })
  send({ ...config, activation: { code: '654321' } })
  assert.deepEqual(await check(), { state: 'code', code: '654321' })
  send(config)
  assert.deepEqual(await check(), { state: 'not-required' })
  send(config, 202)
  assert.deepEqual(await check(), { state: 'failed', reason: 'refused' })
  send({ ...config, activation: { message: example } })
  assert.deepEqual(await code(), { state: 'no-code' })
  assert.ok(sent.every((r) => r.url === OFFICIAL_OTA))
})

test('身份被替换时拒绝代查，已取消的操作不发请求', async (t) => {
  const { home, session, sent, send, code, check } = setup(t)
  send(unbound)
  await code()
  writeFileSync(join(home, 'simulated-device.json'), JSON.stringify(newIdentity()))
  assert.deepEqual(await check(), { state: 'failed', reason: 'identity' })
  assert.deepEqual(await session(GET_CODE, AbortSignal.abort()), { state: 'failed', reason: 'cancelled' })
  assert.deepEqual(await session(CHECK_BINDING, AbortSignal.abort()), {
    state: 'failed',
    reason: 'cancelled',
  })
  assert.equal(sent.length, 1)
})

test('激活查询拒绝跳转，绑定后配置获取失败时独立提示，保留手动重查入口', async (t) => {
  const { send, sent, code, check } = setup(t)
  send(unbound)
  await code()
  send({}, 307)
  assert.deepEqual(await check(), { state: 'failed', reason: 'redirect' })
  send({ device_id: 'SECRET-ID' })
  send({}, 503)
  assert.deepEqual(await check(), { state: 'refresh-needed' })
  send(config)
  assert.deepEqual(await check(), { state: 'not-required' })
  assert.equal(sent.at(-1)?.url, OFFICIAL_OTA)
})

test('取码通道与普通 OTA 隔离，拒绝网址、附加正文、跨站与重复请求，不缓存验证码', async (t) => {
  const { home, session, sent, send } = setup(t)
  const handler = createOtaHandler(
    next(),
    (s) => queryOfficial(s, home),
    () => lastOfficial(home),
    session,
  )
  const request = (action: string, confirm: string, body?: string, cross = false) =>
    handler(
      new Request('http://localhost:2170' + OTA_CHANNEL + '/' + action, {
        method: 'POST',
        headers: { 'x-xiaozhi-ota': confirm, 'sec-fetch-site': cross ? 'cross-site' : 'same-origin' },
        body,
      }),
    )
  for (const rejected of [
    request(GET_CODE, OTA_CONFIRM),
    request(GET_CODE, SHOW_CODE_ONCE, example),
    request(CHECK_BINDING, SHOW_CODE_ONCE),
    request(GET_CODE, SHOW_CODE_ONCE, undefined, true),
    request(CHECK_BINDING, VERIFY_ONCE, '{}'),
    request(GET_CODE + '?url=example.invalid', SHOW_CODE_ONCE),
  ])
    assert.equal((await rejected).status, 403)
  assert.equal(sent.length, 0)
  send(unbound)
  const res = await request(GET_CODE, SHOW_CODE_ONCE)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await res.json(), { state: 'code', code: example })
  assert.doesNotMatch(await (await request(OTA_LAST, OTA_LAST)).text(), /012345|SECRET|example\.invalid/)
  assert.equal((await (await request(GET_CODE, SHOW_CODE_ONCE)).json()).reason, 'busy')
  send({}, 202)
  assert.deepEqual(await (await request(CHECK_BINDING, VERIFY_ONCE)).json(), { state: 'pending' })
  assert.equal((await (await request(CHECK_BINDING, VERIFY_ONCE)).json()).reason, 'busy')
  assert.equal(sent.length, 2)
})
