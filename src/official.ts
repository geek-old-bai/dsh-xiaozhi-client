// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import https from 'node:https'
import type { IncomingMessage } from 'node:http'
import { lstatSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { storage } from './storage.ts'
import { claimDevice } from './device/lease.ts'
import {
  loadIdentity,
  otaPacket,
  DeviceError,
  ensure,
  type Identity,
  type Endpoint,
} from './device/bootstrap.ts'
import {
  CHECK_BINDING,
  displayMs,
  sixDigits,
  type ActivationOperation,
  type ActivationReply,
} from './activation-contract.ts'
import {
  OFFICIAL_OTA,
  failures,
  safeReport,
  officialState,
  type OfficialResult,
  type OfficialSummary,
  type OtaFailure,
} from './official-contract.ts'

const identityHome = storage('official')
const maxBytes = 64 * 1024
export const timeoutMs = 12000

/** Report the software simulator as itself. No serial number, network adapter, LAN details or user data. */
export function officialPacket(identity: Identity, tools = false) {
  const { headers, body } = otaPacket(identity)
  return {
    headers: { ...headers, Accept: 'application/json' },
    body: {
      ...body,
      board: { type: 'xiaozhi-desktop', name: 'xiaozhi-desktop', mac: body.mac_address },
      protocol: {
        features: { mcp: tools, mcp_20260728: tools, udp_probe: false, aec: false, glyph_push: false },
      },
    },
  }
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}
function present(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

/** Read only configuration presence. Never spread or return the upstream response. */
export function projectConfig(payload: unknown): OfficialSummary | undefined {
  const cfg = object(payload)
  if (!cfg) return
  const activation = object(cfg.activation)
  const mqtt = object(cfg.mqtt)
  const ws = object(cfg.websocket)
  const firmware = object(cfg.firmware)
  const time = object(cfg.server_time)?.timestamp
  const hasTime = typeof time === 'number' && Number.isFinite(time) && time > 0
  const hasCode =
    present(activation?.code) ||
    (typeof activation?.code === 'number' && Number.isSafeInteger(activation.code) && activation.code > 0)
  const hasChallenge = present(activation?.challenge)
  const hasFirmware = present(firmware?.version) || present(firmware?.url)
  let websocket: OfficialSummary['websocket'] = ws ? 'incomplete' : 'absent'
  if (present(ws?.url) && URL.canParse(ws.url)) {
    const url = new URL(ws.url)
    if (
      url.hostname &&
      !url.username &&
      !url.password &&
      (url.protocol === 'wss:' || url.protocol === 'ws:')
    )
      websocket = url.protocol === 'wss:' ? 'wss' : 'ws'
  }
  if (
    !hasCode &&
    !hasChallenge &&
    !present(activation?.message) &&
    !hasFirmware &&
    !hasTime &&
    !present(mqtt?.endpoint) &&
    !['wss', 'ws'].includes(websocket)
  )
    return
  return {
    activation: hasCode ? 'code' : hasChallenge ? 'challenge' : activation ? 'required' : 'none',
    mqtt: !mqtt ? 'absent' : present(mqtt.endpoint) ? 'available' : 'incomplete',
    websocket,
    firmware: !hasFirmware ? 'absent' : present(firmware?.url) ? 'offered' : 'no-download',
    serverTime: hasTime,
  }
}

export function responseFailure(status: number): OtaFailure | undefined {
  if (status >= 300 && status < 400) return 'redirect'
  if (status === 429) return 'rate'
  return status === 200 ? undefined : 'refused'
}
function connectionFailure(error: unknown): OtaFailure {
  const code = String(object(error)?.code ?? '')
  if (/^(?:ENOTFOUND|EAI_AGAIN)$/.test(code)) return 'dns'
  if (/CERT|TLS|SSL|SELF_SIGNED/.test(code)) return 'tls'
  if (code === 'ETIMEDOUT') return 'timeout'
  return 'offline'
}

class QueryError extends Error {
  readonly reason: OtaFailure
  constructor(reason: OtaFailure) {
    super(reason)
    this.reason = reason
  }
}

type ActivationInfo = { code?: string; hasChallenge: boolean }
type Capture = (info: ActivationInfo, identity: Identity) => void
async function readJson(body: AsyncIterable<Uint8Array>, type: string | undefined) {
  if (!/^application\/(?:json|[a-z0-9.+-]+\+json)(?:\s*;|$)/i.test(type ?? ''))
    throw new QueryError('format')
  const chunks: Uint8Array[] = []
  let length = 0
  for await (const chunk of body) {
    length += chunk.byteLength
    if (length > maxBytes) throw new QueryError('size')
    chunks.push(chunk)
  }
  let payload: unknown
  try {
    payload = JSON.parse(
      Buffer.concat(chunks)
        .toString('utf8')
        .replace(/^\uFEFF/, ''),
    )
  } catch {
    throw new QueryError('format')
  }
  return payload
}
export async function readOfficialBody(
  body: AsyncIterable<Uint8Array>,
  type: string | undefined,
  capture?: (info: ActivationInfo) => void,
) {
  const payload = await readJson(body, type)
  const config = projectConfig(payload)
  if (!config) throw new QueryError('format')
  if (capture) {
    const activation = object(object(payload)?.activation)
    capture({ code: sixDigits(activation?.code), hasChallenge: present(activation?.challenge) })
  }
  return config
}

// Only the firmware's two fixed HTTPS destinations. v1 activation sends {}.
// Never send a code, a challenge, a browser credential or a callback address.
function post<T>(
  identity: Identity,
  signal: AbortSignal,
  kind: 'config' | 'activate',
  parse: (response: IncomingMessage, status: number) => Promise<T>,
  tools = false,
): Promise<T> {
  const packet = officialPacket(identity, tools)
  const bytes = Buffer.from(kind === 'config' ? JSON.stringify(packet.body) : '{}')
  return new Promise((resolve, reject) => {
    const req = https.request(
      kind === 'config' ? OFFICIAL_OTA : OFFICIAL_OTA + 'activate',
      {
        method: 'POST',
        agent: false,
        signal,
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
        headers: { ...packet.headers, 'Content-Length': bytes.length },
      },
      async (response) => {
        try {
          resolve(await parse(response, response.statusCode ?? 0))
        } catch (e) {
          reject(e)
        } finally {
          response.destroy()
        }
      },
    )
    req.on('error', reject)
    req.end(bytes)
  })
}

function reasonFor(error: unknown, signal: AbortSignal, timeout: AbortSignal): OtaFailure {
  if (signal.aborted) return 'cancelled'
  if (timeout.aborted) return 'timeout'
  return error instanceof QueryError ? error.reason : connectionFailure(error)
}

function requiredIdentity(home: string, expected?: Identity): Identity {
  try {
    const identity = loadIdentity(home)
    if (expected && (expected.deviceId !== identity.deviceId || expected.clientId !== identity.clientId))
      throw new Error()
    return identity
  } catch {
    throw new QueryError('identity')
  }
}

export function officialIdentity(): Identity {
  return requiredIdentity(identityHome)
}
export const claimOfficialDevice = () => claimDevice(identityHome)

/** The official credential must stay in the DSH host. Accept only the fixed TLS v1 service.
 * A URL in an OTA response cannot turn the client into a generic forwarder. */
export function officialVoiceConfig(value: unknown): Endpoint {
  const config = object(value)
  ensure(config, 'PROFILE', '官方语音配置无效')
  ensure(config.activation == null, 'ACTIVATION', '设备待激活，请先在「小智设备 → 设备激活」完成绑定。')
  const ws = object(config.websocket)
  ensure(
    ws &&
      typeof ws.url === 'string' &&
      /^wss:\/\/api\.tenclass\.net(?::443)?\/xiaozhi\/v1\/?$/.test(ws.url),
    'ORIGIN',
    '官方未返回受支持的加密语音地址。',
  )
  ensure(ws.version == null || ws.version === 1, 'VERSION', '当前客户端支持小智 WebSocket v1。')
  ensure(
    typeof ws.token === 'string' && /^(?:Bearer )?[\x21-\x7E]{1,2048}$/.test(ws.token),
    'TOKEN',
    '官方未返回有效的语音凭据，请检查设备绑定。',
  )
  return { url: ws.url, token: ws.token }
}

export async function officialVoiceEndpoint(
  identity: Identity,
  signal: AbortSignal,
  tools = false,
): Promise<Endpoint> {
  const timeout = AbortSignal.timeout(timeoutMs)
  const stop = AbortSignal.any([signal, timeout])
  try {
    stop.throwIfAborted()
    const device = requiredIdentity(identityHome, identity)
    const result = await post(
      device,
      stop,
      'config',
      async (response, status) => {
        const error = responseFailure(status)
        if (error) throw new QueryError(error)
        return officialVoiceConfig(await readJson(response, response.headers['content-type']))
      },
      tools,
    )
    stop.throwIfAborted()
    return result
  } catch (e) {
    if (e instanceof DeviceError) throw e
    throw new DeviceError('OTA', failures[reasonFor(e, signal, timeout)])
  }
}

async function performQuery(
  signal: AbortSignal,
  home: string,
  capture?: Capture,
  expected?: Identity,
): Promise<OfficialResult> {
  const began = performance.now()
  const checkedAt = new Date().toISOString()
  let httpStatus: number | null = null
  const clock = () => ({ checkedAt, elapsedMs: Math.round(performance.now() - began), httpStatus })
  const timeout = AbortSignal.timeout(timeoutMs)
  const stop = AbortSignal.any([signal, timeout])
  try {
    stop.throwIfAborted()
    const identity = requiredIdentity(home, expected)
    const config = await post(identity, stop, 'config', async (response, status) => {
      httpStatus = status
      const failure = responseFailure(status)
      if (failure) throw new QueryError(failure)
      return readOfficialBody(
        response,
        response.headers['content-type'],
        capture ? (info) => capture(info, identity) : undefined,
      )
    })
    stop.throwIfAborted()
    return { ...clock(), state: officialState(config), config }
  } catch (e) {
    return { ...clock(), state: 'failed', reason: reasonFor(e, signal, timeout) }
  }
}

export function lastOfficial(home = identityHome): OfficialResult | null {
  try {
    const lastFile = join(home, 'last-check.json')
    const stat = lstatSync(lastFile)
    if (!stat.isFile() || stat.size > 2048) return null
    return safeReport(JSON.parse(readFileSync(lastFile, 'utf8'))) ?? null
  } catch {
    return null
  }
}

async function report(
  signal: AbortSignal,
  home: string,
  capture?: Capture,
  expected?: Identity,
): Promise<OfficialResult> {
  const data = await performQuery(signal, home, capture, expected)
  const clean = safeReport(data)
  if (clean && !signal.aborted && !(clean.state === 'failed' && clean.reason === 'identity')) {
    const lastFile = join(home, 'last-check.json')
    const temp = lastFile + '.' + randomUUID() + '.tmp'
    let created = false
    try {
      writeFileSync(temp, JSON.stringify(clean), { flag: 'wx', mode: 0o600 })
      created = true
      renameSync(temp, lastFile)
    } catch {
      // The live check remains useful even if the local report cannot be saved.
      if (created)
        try {
          unlinkSync(temp)
        } catch {}
    }
  }
  return data
}

// The general OTA button and CLI never receive the code.
export function queryOfficial(signal: AbortSignal, home = identityHome): Promise<OfficialResult> {
  return report(signal, home)
}

/** Keep only whether a recent response enabled v1 activation for this exact identity.
 * No polling. A user check without a challenge repeats OTA, not /activate. */
export function createActivationSession(home = identityHome) {
  let session: { identity: Identity; hasChallenge: boolean; until: number } | undefined
  return async (action: ActivationOperation, signal: AbortSignal): Promise<ActivationReply> => {
    const previous = session && session.until > Date.now() ? session : undefined
    const check = action === CHECK_BINDING
    let confirmed = false
    if (check && previous?.hasChallenge) {
      const timeout = AbortSignal.timeout(20000)
      const stop = AbortSignal.any([signal, timeout])
      try {
        stop.throwIfAborted()
        const identity = requiredIdentity(home, previous.identity)
        const status = await post(identity, stop, 'activate', async (_response, status) => {
          if (status === 200 || status === 202) return status
          throw new QueryError(responseFailure(status) ?? 'refused')
        })
        stop.throwIfAborted()
        if (status === 202) return { state: 'pending' }
        session = undefined
        confirmed = true
      } catch (error) {
        return { state: 'failed', reason: reasonFor(error, signal, timeout) }
      }
    }
    let code: string | undefined
    const result = await report(
      signal,
      home,
      (info, identity) => {
        if (signal.aborted) return
        code = info.code
        session = { identity, hasChallenge: info.hasChallenge, until: Date.now() + displayMs }
      },
      check ? previous?.identity : undefined,
    )
    if (signal.aborted) return { state: 'failed', reason: 'cancelled' }
    if (result.state === 'failed')
      return confirmed ? { state: 'refresh-needed' } : { state: 'failed', reason: result.reason }
    if (result.state === 'activation-required') return code ? { state: 'code', code } : { state: 'no-code' }
    session = undefined
    if (confirmed) return { state: 'bound' }
    return { state: result.state === 'configured' ? 'not-required' : 'no-code' }
  }
}
