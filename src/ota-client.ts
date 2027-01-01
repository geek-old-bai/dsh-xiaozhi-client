// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import {
  CHECK_BINDING,
  GET_CODE,
  SHOW_CODE_ONCE,
  VERIFY_ONCE,
  activationReply,
  type ActivationOperation,
  type ActivationReply,
} from './activation-contract.ts'
import {
  OTA_CHANNEL,
  OTA_LAST,
  OTA_ACTION,
  OTA_CONFIRM,
  safeReport,
  type OfficialResult,
} from './official-contract.ts'

type Requester = (path: string, options: RequestInit) => Promise<Response>

/** Frontend adapter for the DSH host. Consumers cannot supply a destination,
 * see device tokens, change the request headers, or start a background poll. */
export function createOtaClient(
  lifetime: AbortSignal,
  request: Requester = (path, options) => fetch(path, options),
) {
  async function post(action: string, marker: string, signal: AbortSignal): Promise<unknown> {
    const scope = AbortSignal.any([lifetime, signal])
    scope.throwIfAborted()
    const response = await request('.' + OTA_CHANNEL + '/' + action, {
      method: 'POST',
      headers: { 'x-xiaozhi-ota': marker },
      credentials: 'same-origin',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: scope,
    })
    scope.throwIfAborted()
    if (!response.ok) throw Error('小智设备接口暂不可用。')
    const data: unknown = await response.json()
    scope.throwIfAborted()
    return data
  }
  async function report(live: boolean, signal: AbortSignal): Promise<OfficialResult | null> {
    const data = await post(live ? OTA_ACTION : OTA_LAST, live ? OTA_CONFIRM : OTA_LAST, signal)
    if (data === null && !live) return null
    const value = safeReport(data)
    if (!value) throw Error('设备查询结果格式不正确。')
    return value
  }
  return {
    last: (signal: AbortSignal) => report(false, signal),
    check: (signal: AbortSignal) => report(true, signal),
    async activation(
      action: ActivationOperation,
      signal: AbortSignal,
      displayedCode?: string,
    ): Promise<ActivationReply> {
      if (action !== GET_CODE && action !== CHECK_BINDING) throw Error('未知的激活操作。')
      const data = await post(action, action === CHECK_BINDING ? VERIFY_ONCE : SHOW_CODE_ONCE, signal)
      const result = activationReply(data)
      if (!result) return { state: 'failed', reason: 'format' }
      // A challenge-free check repeats OTA and can return the code again.
      // Compare only in memory. Never send or expose a code from a status check.
      if (action === CHECK_BINDING && result.state === 'code') {
        if (!displayedCode) return { state: 'failed', reason: 'format' }
        return { state: result.code === displayedCode ? 'pending' : 'no-code' }
      }
      return result
    },
  }
}
