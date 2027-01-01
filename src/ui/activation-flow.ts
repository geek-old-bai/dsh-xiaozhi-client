// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import {
  GET_CODE,
  CHECK_BINDING,
  verifyMs,
  displayMs,
  type ActivationOperation,
  type ActivationReply,
} from '../activation-contract.ts'
import type { XiaozhiService } from '../service.ts'

export const waitingMessage = '在小智控制台提交六位码后，这里会自动检查绑定状态。'
export const retryMessage = '暂时无法确认绑定，稍后会自动再查。'

/** Only a user-initiated code request can start a bounded polling session. */
export function activationFlow(
  ota: Pick<XiaozhiService['ota'], 'activation'>,
  lifetime: AbortSignal,
  view: {
    live(): boolean
    start(action: ActivationOperation, automatic: boolean): void
    result(reply: ActivationReply, waiting: boolean): void
    expired(): void
  },
) {
  let poll: ReturnType<typeof setTimeout> | undefined
  let expiry: ReturnType<typeof setTimeout> | undefined
  let job: AbortController | undefined
  let code = ''
  let until = 0
  let nextCheck = 0
  let delay = verifyMs

  function stop() {
    clearTimeout(poll)
    clearTimeout(expiry)
    const active = job
    job = undefined
    code = ''
    until = 0
    delay = verifyMs
    active?.abort()
  }
  lifetime.addEventListener('abort', stop, { once: true })

  function expire() {
    if (!code || Date.now() < until) return false
    stop()
    if (!lifetime.aborted && view.live()) view.expired()
    return true
  }
  function schedule() {
    clearTimeout(poll)
    const wait = Math.max(delay, nextCheck - Date.now())
    if (code && Date.now() + wait < until) poll = setTimeout(() => void run(CHECK_BINDING, true), wait)
  }
  async function run(action: ActivationOperation, automatic = false) {
    if (lifetime.aborted || !view.live()) return stop()
    if (job || expire()) return
    const checking = action === CHECK_BINDING
    if (automatic && !code) return
    if (checking && Date.now() < nextCheck) return
    clearTimeout(poll)
    if (checking) nextCheck = Date.now() + verifyMs
    else stop()
    const task = (job = new AbortController())
    const signal = AbortSignal.any([lifetime, task.signal, AbortSignal.timeout(checking ? 36000 : 16000)])
    view.start(action, automatic)
    let reply: ActivationReply
    try {
      signal.throwIfAborted()
      reply = await ota.activation(action, signal, code || undefined)
      signal.throwIfAborted()
    } catch {
      reply = { state: 'failed', reason: signal.aborted ? 'timeout' : 'unavailable' }
    }
    if (job !== task) return
    job = undefined
    if (lifetime.aborted || !view.live()) return stop()
    if (expire()) return
    if (action === GET_CODE && reply.state === 'code') {
      code = reply.code
      until = Date.now() + displayMs
      expiry = setTimeout(expire, displayMs)
    } else if (reply.state === 'pending') {
      delay = verifyMs
    } else if (
      reply.state === 'failed' &&
      code &&
      ['busy', 'rate', 'timeout', 'offline', 'dns', 'unavailable'].includes(reply.reason)
    ) {
      delay = reply.reason === 'rate' ? 30000 : Math.min(delay * 2, 30000)
    } else {
      stop()
    }
    schedule()
    view.result(reply, !!code)
  }
  return {
    run,
    stop,
    expire,
    get busy() {
      return !!job
    },
    get until() {
      return until
    },
    get nextCheck() {
      return nextCheck
    },
  }
}
