// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { request } from 'node:http'
import { request as secureRequest } from 'node:https'
import { privateHost, serverProfile } from '../voice-contract.ts'
import { join } from 'node:path'

export type Identity = { deviceId: string; clientId: string }
export type Target = { ota: string; wsPort?: number; selfHosted?: true }
export type Endpoint = { url: string; token: string }
export type Json = Record<string, unknown>

export class DeviceError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}
export function ensure(ok: unknown, code: string, message: string): asserts ok {
  if (!ok) throw new DeviceError(code, message)
}
export function record(value: unknown): Json {
  ensure(value && typeof value === 'object' && !Array.isArray(value), 'PROFILE', '配置或报文格式不正确')
  return value as Json
}

export function newIdentity(): Identity {
  const bytes = randomBytes(5).toString('hex').match(/../g)!
  return { deviceId: ['02', ...bytes].join(':').toUpperCase(), clientId: randomUUID() }
}
function checkedIdentity(value: unknown): Identity {
  const { deviceId, clientId } = record(value)
  ensure(
    typeof deviceId === 'string' &&
      /^02(?::[0-9A-F]{2}){5}$/.test(deviceId) &&
      typeof clientId === 'string' &&
      /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(clientId),
    'IDENTITY',
    '本机模拟设备标识无效',
  )
  return { deviceId, clientId }
}
/** A random software identity per isolated profile. Never inspect a network adapter. */
export function loadIdentity(home: string): Identity {
  mkdirSync(home, { recursive: true })
  const file = join(home, 'simulated-device.json')
  try {
    writeFileSync(file, JSON.stringify(newIdentity()), { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw new DeviceError('IDENTITY', '创建模拟设备失败')
  }
  try {
    return checkedIdentity(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    throw new DeviceError('IDENTITY', '读取本机模拟设备标识失败')
  }
}

export function localAddress(raw: unknown, kind: 'ota' | 'ws') {
  const parts =
    typeof raw === 'string' &&
    /^(http|ws):\/\/(localhost|127\.0\.0\.1|\[::1\])(?::([1-9]\d{0,4}))?(\/xiaozhi\/(?:ota|v1)\/?)$/.exec(raw)
  ensure(
    parts &&
      Number(parts[3] || 80) <= 65535 &&
      parts[1] === (kind === 'ota' ? 'http' : 'ws') &&
      parts[4].replace(/\/$/, '') === (kind === 'ota' ? '/xiaozhi/ota' : '/xiaozhi/v1'),
    'LOCAL',
    '仅支持本机回环地址及小智协议路径',
  )
  const hostname = parts[2] === '[::1]' ? '::1' : '127.0.0.1'
  const port = Number(parts[3] || 80)
  return {
    hostname,
    port,
    path: parts[4],
    url: parts[1] + '://' + (hostname === '::1' ? '[::1]' : hostname) + ':' + port + parts[4],
  }
}

export function otaPacket(identity: Identity) {
  const { deviceId, clientId } = checkedIdentity(identity)
  return {
    headers: {
      'Device-Id': deviceId,
      'Client-Id': clientId,
      'Activation-Version': '1',
      'User-Agent': 'xiaozhi-desktop/1.0.0',
      'Content-Type': 'application/json',
      'Accept-Language': 'zh-CN',
    },
    body: {
      version: 2,
      language: 'zh-CN',
      mac_address: deviceId,
      uuid: clientId,
      chip_model_name: 'esp32s3',
      application: { name: 'xiaozhi-desktop', version: '1.0.0' },
      board: { type: 'xiaozhi-local' },
    },
  }
}

/** Only a WebSocket v1 endpoint is consumed. Never follow a firmware or activation link. */
export function readConfig(value: unknown, target: Target): Endpoint {
  const ota = addressFor(target)
  const cfg = record(value)
  ensure(cfg.activation == null, 'ACTIVATION', '此服务要求激活，请先完成设备配置')
  ensure(cfg.mqtt == null || cfg.websocket != null, 'MQTT', '本地版只支持 WebSocket')
  const ws = record(cfg.websocket)
  let url: string
  if (target.selfHosted) {
    ensure(typeof ws.url === 'string' && ws.url.length <= 1024, 'ORIGIN', '自建服务未返回 WebSocket 地址')
    const socket = new URL(ws.url)
    ensure(
      !socket.username &&
        !socket.password &&
        !socket.hash &&
        /\/xiaozhi\/v1\/?$/.test(socket.pathname) &&
        (socket.protocol === 'wss:' || (socket.protocol === 'ws:' && !ota.secure)),
      'ORIGIN',
      '自建服务返回的 WebSocket 地址无效',
    )
    // The Python server may advertise the host's LAN IP even on localhost.
    // Keep the user-selected host and use the advertised port and path.
    const host = new URL(target.ota).hostname
    if (socket.hostname !== host && !ota.secure && privateHost(socket.hostname)) socket.hostname = host
    ensure(socket.hostname === host, 'ORIGIN', 'WebSocket 和 OTA 需要使用同一主机')
    url = socket.href
  } else {
    const address = localAddress(ws.url, 'ws')
    ensure(
      ota.hostname === address.hostname && address.port === (target.wsPort ?? ota.port),
      'ORIGIN',
      '返回的 WebSocket 地址与指定的本机端口不匹配',
    )
    url = address.url
  }
  ensure(ws.version == null || ws.version === 1, 'VERSION', '仅支持 WebSocket 协议 v1')
  const token = ws.token ?? ''
  ensure(
    typeof token === 'string' && /^(?:Bearer )?[\x21-\x7E]{0,2048}$/.test(token),
    'TOKEN',
    '认证信息无效',
  )
  return { url, token }
}

function addressFor(target: Target) {
  if (!target.selfHosted) return { ...localAddress(target.ota, 'ota'), secure: false }
  const profile = serverProfile({ kind: 'selfHosted', ota: target.ota })
  ensure(profile?.kind === 'selfHosted', 'OTA', '自建 OTA 地址无效')
  const url = new URL(profile.ota)
  const secure = url.protocol === 'https:'
  return {
    hostname: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port || (secure ? 443 : 80)),
    path: url.pathname,
    secure,
  }
}

export async function bootstrap(target: Target, identity: Identity, signal: AbortSignal): Promise<Endpoint> {
  const { hostname, port, path, secure } = addressFor(target)
  const data = otaPacket(identity)
  const body = Buffer.from(JSON.stringify(data.body))
  const timer = AbortSignal.timeout(4500)
  const config = await new Promise<unknown>((resolve, reject) => {
    const fail = () =>
      reject(
        new DeviceError(
          signal.aborted ? 'CANCELLED' : 'OTA',
          signal.aborted
            ? '连接已取消'
            : timer.aborted
              ? '本机 OTA 响应超时'
              : target.selfHosted
                ? '无法连接自建 OTA，请检查地址。'
                : '无法连接本机 OTA，请检查端口',
        ),
      )
    const req = (secure ? secureRequest : request)(
      {
        hostname,
        port,
        path,
        method: 'POST',
        agent: false,
        signal: AbortSignal.any([timer, signal]),
        headers: { ...data.headers, 'Content-Length': body.length },
      },
      async (response) => {
        try {
          ensure(
            response.statusCode === 200 &&
              /^application\/json\b/i.test(response.headers['content-type'] ?? ''),
            'STATUS',
            '本机 OTA 未返回有效配置',
          )
          let size = 0
          const parts: Buffer[] = []
          for await (const part of response) {
            size += part.length
            ensure(size <= 16384, 'SIZE', 'OTA 配置过大')
            parts.push(part)
          }
          resolve(JSON.parse(Buffer.concat(parts).toString('utf8')))
        } catch (error) {
          reject(error instanceof DeviceError ? error : new DeviceError('PROFILE', '无法读取 OTA 配置'))
        } finally {
          response.destroy()
        }
      },
    )
    req.on('error', fail)
    req.end(body)
  })
  ensure(!signal.aborted, 'CANCELLED', '连接已取消')
  return readConfig(config, target)
}
