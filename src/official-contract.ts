// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

/** Shared by the DSH panel and CLI. This projection contains no URLs, IDs, credentials or codes. */
export const OFFICIAL_OTA = 'https://api.tenclass.net/xiaozhi/ota/'
export const OTA_CHANNEL = '/api/dsh-xiaozhi-client'
export const OTA_ACTION = 'check-official-ota'
export const OTA_LAST = 'last-official-check'
export const OTA_CONFIRM = 'check-public-configuration-once'

export type OfficialSummary = {
  activation: 'code' | 'challenge' | 'required' | 'none'
  mqtt: 'available' | 'incomplete' | 'absent'
  websocket: 'wss' | 'ws' | 'incomplete' | 'absent'
  firmware: 'offered' | 'no-download' | 'absent'
  serverTime: boolean
}
export const failures = {
  identity: '无法读取本机的官方测试设备标识。',
  offline: '无法连接官方 OTA，请检查网络。',
  dns: '无法解析官方 OTA 域名。',
  timeout: '官方 OTA 请求超时。',
  tls: '无法验证官方 OTA 的安全连接。',
  redirect: '官方地址返回了跳转，客户端未继续请求。',
  refused: '官方服务未接受查询。',
  rate: '请求过于频繁，请稍后再试。',
  format: '返回内容不是可识别的 OTA 配置。',
  size: '官方响应超出大小限制。',
  cancelled: '查询已取消。',
  unavailable: '没有连接到 DSH 的本机客户端，请检查插件并重启 DSH。',
  busy: '刚刚已发起查询，请稍后再试。',
} as const
export type OtaFailure = keyof typeof failures
export type OfficialResult = { checkedAt: string; elapsedMs: number; httpStatus: number | null } & (
  | { state: 'activation-required' | 'configured' | 'configuration-only'; config: OfficialSummary }
  | { state: 'failed'; reason: OtaFailure }
)

export function describeOfficial(result: OfficialResult) {
  if (result.state === 'failed') return failures[result.reason]
  if (result.state === 'activation-required') return '已收到官方配置，设备待激活。'
  if (result.state === 'configured') return '已收到官方通信配置，未建立通话。'
  return '已收到官方配置，未取得可用的通信参数。'
}

export function officialState(c: OfficialSummary) {
  if (c.activation !== 'none') return 'activation-required'
  if (c.mqtt === 'available' || c.websocket === 'ws' || c.websocket === 'wss') return 'configured'
  return 'configuration-only'
}

// Both the file and the DSH response are untrusted. Rebuild a fresh value from known
// enums, including nested fields. Additional data must not be returned to the panel.
export function safeReport(value: unknown): OfficialResult | undefined {
  if (!value || typeof value !== 'object') return
  const v = value as OfficialResult
  const { checkedAt, elapsedMs, httpStatus } = v
  if (
    typeof checkedAt !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(checkedAt) ||
    !Number.isFinite(Date.parse(checkedAt)) ||
    !Number.isSafeInteger(elapsedMs) ||
    elapsedMs < 0 ||
    !(httpStatus === null || (Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599))
  )
    return
  const meta = { checkedAt, elapsedMs, httpStatus }
  if (v.state === 'failed') {
    if (typeof v.reason !== 'string' || !Object.hasOwn(failures, v.reason)) return
    return { ...meta, state: 'failed', reason: v.reason }
  }
  if (httpStatus !== 200 || !v.config || typeof v.config !== 'object') return
  const { activation, mqtt, websocket, firmware, serverTime } = v.config
  if (
    !['code', 'challenge', 'required', 'none'].includes(activation) ||
    !['available', 'incomplete', 'absent'].includes(mqtt) ||
    !['wss', 'ws', 'incomplete', 'absent'].includes(websocket) ||
    !['offered', 'no-download', 'absent'].includes(firmware) ||
    typeof serverTime !== 'boolean'
  )
    return
  const config = { activation, mqtt, websocket, firmware, serverTime }
  if (v.state !== officialState(config)) return
  return { ...meta, state: v.state, config }
}
