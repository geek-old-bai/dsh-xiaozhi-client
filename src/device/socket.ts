// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import WebSocket from 'ws'
import { DeviceMcp } from '../mcp/device.ts'
import { McpRegistry } from '../mcp/registry.ts'
import { claimOfficialDevice, officialVoiceEndpoint } from '../official.ts'
import { bootstrap, DeviceError, ensure, type Identity, type Target } from './bootstrap.ts'
import { DeviceTurn, acceptHello, greeting, socketHeaders, type DeviceEvent, type Status } from './session.ts'

const cancelled = () => new DeviceError('CANCELLED', '连接已结束')
const lost = () => new DeviceError('SOCKET', '小智连接已断开')

/** Outgoing PC device. It never listens for connections. One stop invalidates all pending work. */
export class XiaozhiClient {
  #identity: Identity
  #emit: (event: DeviceEvent) => void
  #lifetime?: AbortController
  #socket?: WebSocket
  #turn?: DeviceTurn
  #registry: McpRegistry
  #releaseDevice?: () => void
  #phase: Status = { type: 'state', phase: 'offline', message: '未连接' }
  #retry?: ReturnType<typeof setTimeout>
  #tries = 0
  constructor(identity: Identity, emit: (event: DeviceEvent) => void, registry = new McpRegistry()) {
    this.#registry = registry
    this.#identity = identity
    this.#emit = emit
  }
  get status(): Status {
    return { ...this.#phase }
  }
  get turn(): DeviceTurn {
    ensure(this.#turn, 'OFFLINE', '小智尚未连接')
    return this.#turn
  }
  #state(phase: Status['phase'], message: string, format?: Status['format'], failure?: Status['failure']) {
    this.#phase = {
      type: 'state',
      phase,
      message,
      ...(format ? { format } : {}),
      ...(failure ? { failure } : {}),
    }
    this.#emit(this.status)
  }
  #release() {
    this.#turn?.dispose()
    this.#turn = undefined
    this.#socket?.terminate()
    this.#socket = undefined
    this.#releaseDevice?.()
    this.#releaseDevice = undefined
  }
  disconnect() {
    clearTimeout(this.#retry)
    this.#lifetime?.abort()
    this.#lifetime = undefined
    this.#release()
    if (this.#phase.phase !== 'offline') this.#state('offline', '已断开')
  }
  async connect(target: Target | 'official') {
    this.disconnect()
    this.#tries = 0
    const lifetime = (this.#lifetime = new AbortController())
    try {
      await this.#open(target === 'official' ? target : { ...target }, lifetime.signal)
      return this.status
    } catch (e) {
      if (lifetime.signal.aborted) throw cancelled()
      this.#release()
      const err = e instanceof DeviceError ? e : lost()
      this.#state('error', err.message)
      throw err
    }
  }
  #reconnect(target: Target, signal: AbortSignal) {
    if (signal.aborted) return
    this.#release()
    if (this.#tries >= 3) {
      this.#state('error', '连接中断，请检查本机服务后重试')
      return
    }
    this.#state('retrying', '连接中断，正在重新握手')
    const delay = 500 * 2 ** this.#tries++
    this.#retry = setTimeout(
      () => void this.#open(target, signal).catch(() => this.#reconnect(target, signal)),
      delay,
    )
  }
  async #open(target: Target | 'official', signal: AbortSignal) {
    if (signal.aborted) throw cancelled()
    this.#state('ota', target === 'official' ? '正在获取小智官方配置' : '正在获取本机配置')
    if (target === 'official') this.#releaseDevice = claimOfficialDevice()
    const address =
      target === 'official'
        ? await officialVoiceEndpoint(this.#identity, signal, true)
        : await bootstrap(target, this.#identity, signal)
    if (signal.aborted) throw cancelled()
    this.#state('connecting', '正在连接小智')
    const ws = (this.#socket = new WebSocket(address.url, {
      headers: socketHeaders(this.#identity, address, target === 'official'),
      agent: false,
      followRedirects: false,
      handshakeTimeout: target === 'official' ? 9000 : 4500,
      rejectUnauthorized: true,
      perMessageDeflate: false,
      maxPayload: 32768,
    }))
    await new Promise<void>((resolve, reject) => {
      let ready = false,
        done = false
      const abort = () => fail(cancelled())
      const timer = setTimeout(
        () => fail(new DeviceError('TIMEOUT', '小智握手超时')),
        target === 'official' ? 12000 : 5500,
      )
      const cleanup = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
      }
      const fail = (err: DeviceError, transient = err.code === 'SOCKET') => {
        if (done) return
        done = true
        cleanup()
        if (!ready) reject(err)
        if (this.#socket !== ws) return
        if (ready && !signal.aborted && target !== 'official' && !target.selfHosted)
          this.#reconnect(target, signal)
        else {
          this.#release()
          if (ready && !signal.aborted)
            this.#state(
              'error',
              err.code === 'FRAME'
                ? '小智返回了无法解析的语音消息。请重新开启。'
                : err.code === 'REMOTE_CLOSE'
                  ? err.message
                  : target !== 'official'
                    ? '本机服务已结束通话。'
                    : '小智官方语音通道已关闭。请检查网络，并确认同一设备没有在其他窗口通话。',
              undefined,
              transient ? 'socket' : undefined,
            )
        }
      }
      const send = (frame: string | Uint8Array) => {
        ensure(
          ws === this.#socket && !signal.aborted && ws.readyState === WebSocket.OPEN,
          'CLOSED',
          '连接已断开',
        )
        ensure(ws.bufferedAmount < 128 * 1024, 'BUSY', '音频发送过慢')
        ws.send(frame, { binary: typeof frame !== 'string' }, (e) => {
          if (e) fail(lost())
        })
      }
      signal.addEventListener('abort', abort, { once: true })
      ws.on('error', () => fail(lost()))
      ws.on('unexpected-response', (_req, response) => {
        response.destroy()
        fail(
          new DeviceError(
            'UPGRADE',
            response.statusCode === 401 || response.statusCode === 403
              ? '小智未接受本次连接，请核对设备绑定。'
              : '小智语音握手失败，请稍后重试。',
          ),
        )
      })
      ws.on('close', (code) =>
        fail(
          target === 'official' && Number.isInteger(code)
            ? new DeviceError(
                'REMOTE_CLOSE',
                '小智官方语音连接已关闭（' + code + '）。请检查网络和同一设备的其他通话。',
              )
            : lost(),
          [1000, 1001, 1005, 1006, 1011, 1012, 1013, 1014].includes(code),
        ),
      )
      ws.on('open', () => {
        if (signal.aborted || done) return
        this.#state('hello', '正在协商语音格式')
        try {
          send(JSON.stringify(greeting(target === 'official' || !!target.selfHosted)))
        } catch {
          fail(lost())
        }
      })
      ws.on('message', (data, binary) => {
        if (signal.aborted || done || this.#socket !== ws) return
        try {
          const buf = Array.isArray(data)
            ? Buffer.concat(data)
            : Buffer.isBuffer(data)
              ? data
              : Buffer.from(data)
          const value = binary ? buf : JSON.parse(buf.toString('utf8'))
          if (ready) {
            this.#turn?.receive(value)
            return
          }
          const { id, format } = acceptHello(value)
          const tools =
            target === 'official' || target.selfHosted
              ? new DeviceMcp(id, this.#registry, format, send, this.#emit)
              : undefined
          this.#turn = new DeviceTurn(
            id,
            send,
            (event) => {
              this.#emit(event)
              if (event.type === 'ended') this.disconnect()
            },
            tools,
            target !== 'official' && !!target.selfHosted,
          )
          ready = true
          cleanup()
          this.#state('ready', '小智已连接', format)
          resolve()
        } catch (e) {
          fail(e instanceof DeviceError ? e : new DeviceError('FRAME', '小智消息格式不正确'))
        }
      })
    })
  }
}
