// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../service.ts'
import { activationFlow, waitingMessage, retryMessage } from './activation-flow.ts'
import { failures } from '../official-contract.ts'
import {
  GET_CODE,
  CHECK_BINDING,
  refreshMs,
  XIAOZHI_CONSOLE,
  type ActivationReply,
} from '../activation-contract.ts'

export const activationTemplate = `
<section id="activationPane" aria-labelledby="activationTab" hidden>
  <div class="bind-card">
    <div class="bind-heading">
      <strong id="codeTitle">六位设备激活码</strong>
      <span id="codeTimer">仅本次显示</span>
    </div>
    <div id="codeDigits" role="group" aria-labelledby="codeTitle" dir="ltr"></div>
    <div class="bind-controls">
      <button id="getCode" type="button" aria-describedby="codeInfo">获取激活码</button>
      <button id="copyCode" type="button" hidden>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="7" y="6" width="10" height="12" rx="2"/><path d="M4 14H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v1"/></svg>
        <span>复制激活码</span>
      </button>
      <button type="button" id="cancelBinding" hidden>取消等待</button>
    </div>
    <p id="codeInfo">点击取码将用本机模拟设备身份访问小智官方。请勿将激活码发给他人。</p>
  </div>
  <ol class="bind-steps">
    <li>
      <div><strong>登录小智控制台</strong><span class="console-url">xiaozhi.me/console/</span></div>
      <a id="openConsole" href="${XIAOZHI_CONSOLE}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">打开控制台<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3h5v5M17 3l-8 8M8 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4"/></svg></a>
    </li>
    <li><div><strong>选择智能体，点击「添加设备」</strong><p>在官方页面输入上方六位码并提交，再回到这里。</p></div></li>
  </ol>
  <div id="bindingResult" role="status" aria-live="polite" aria-atomic="true" hidden>
    <strong id="bindingPhase"></strong><p id="bindingMessage"></p>
  </div>
  <button type="button" id="verifyBinding">检查绑定状态</button>
</section>`

export function attachActivation(
  root: ShadowRoot,
  lifetime: AbortSignal,
  core: Pick<XiaozhiService, 'ota' | 'invoke'>,
) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!
  const btn = (id: string) => el<HTMLButtonElement>(id)
  const dialog = el<HTMLDialogElement>('device')
  const pane = el('activationPane'),
    results = el('bindingResult'),
    cells = el('codeDigits')
  const get = btn('getCode'),
    copy = btn('copyCode'),
    check = btn('verifyBinding'),
    cancel = btn('cancelBinding')
  const digits = Array.from({ length: 6 }, () => cells.appendChild(document.createElement('span')))
  const note = el('codeInfo'),
    initialNote = note.textContent
  let code = '',
    nextGet = 0
  let timer: number | undefined
  let done = false
  const opened = () => dialog.open && !pane.hidden && !lifetime.aborted
  function status(label = '', message = '', type = 'notice') {
    results.hidden = !label
    results.dataset.state = type
    el('bindingPhase').textContent = label
    el('bindingMessage').textContent = message
  }
  function clearCode() {
    code = ''
    copy.querySelector('span')!.textContent = '复制激活码'
    note.textContent = initialNote
  }
  function countdown(ms: number) {
    const seconds = Math.ceil(ms / 1000)
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  }
  function draw() {
    if (flow.expire()) return
    const now = Date.now()
    const { until, nextCheck, busy } = flow
    const visible = code && opened() && !document.hidden
    for (const [index, digit] of digits.entries()) {
      const next = visible ? code[index] : code ? '•' : '–'
      if (digit.textContent !== next) digit.textContent = next
    }
    cells.dataset.filled = String(Boolean(visible))
    el('codeTimer').textContent = code ? '本机 ' + countdown(until - now) + ' 后隐藏' : '仅本次显示'
    get.textContent =
      (code ? '重新获取' : '获取激活码') +
      (now < nextGet ? ' · ' + Math.ceil((nextGet - now) / 1000) + ' 秒' : '')
    get.disabled = now < nextGet || busy
    check.disabled = now < nextCheck || busy
    get.hidden = busy && !code
    copy.hidden = !visible
    cancel.hidden = !busy && !code
    check.hidden = busy && !code
    check.textContent =
      (done ? '再次检查' : code ? '已提交，检查绑定' : '检查绑定状态') +
      (!code && now < nextCheck ? ' · ' + Math.ceil((nextCheck - now) / 1000) + ' 秒' : '')
    pane.dataset.done = String(done)
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
    if (opened() && (code || now < nextGet || now < nextCheck))
      timer = window.setTimeout(
        draw,
        Math.max(
          100,
          Math.min(1000, ...[until, nextGet, nextCheck].filter((n) => n > now).map((n) => n - now)),
        ),
      )
  }
  function render(reply: ActivationReply, waiting: boolean) {
    if (reply.state === 'failed') {
      if (!waiting) clearCode()
      status('本次操作未完成', waiting ? retryMessage : failures[reply.reason], 'error')
      return
    }
    if (reply.state === 'pending') {
      status(
        '仍在等待绑定',
        waiting ? waitingMessage : '请在官方控制台提交设备码。若已提交，可稍后再检查。',
      )
      return
    }
    clearCode()
    done = false
    if (reply.state === 'code') {
      code = reply.code
      nextGet = Date.now() + refreshMs
      note.textContent = '请在小智控制台输入这六位数字。如提示验证码已失效，请重新获取。'
      status('仍在等待绑定', waitingMessage)
    } else if (reply.state === 'no-code') {
      status('暂未取得六位码', '请稍后重新获取，或在控制台核对设备列表。', 'error')
    } else {
      done = true
      if (reply.state === 'bound') status('设备已绑定', '官方已确认激活，设备配置已更新。', 'success')
      if (reply.state === 'refresh-needed')
        status('已确认绑定，配置待更新', '请稍后到「官方 OTA」重新查询配置。')
      if (reply.state === 'not-required')
        status('官方未要求激活', '已收到通信配置。请在小智控制台的设备列表核对绑定。')
    }
  }
  const flow = activationFlow(core.ota, lifetime, {
    live: opened,
    start(action, automatic) {
      if (action === GET_CODE) {
        clearCode()
        nextGet = Date.now() + refreshMs
      }
      if (!automatic) {
        status(action === CHECK_BINDING ? '正在检查绑定…' : '正在获取激活码…')
        pane.setAttribute('aria-busy', 'true')
      }
      draw()
    },
    result(reply, waiting) {
      pane.removeAttribute('aria-busy')
      render(reply, waiting)
      draw()
    },
    expired() {
      clearCode()
      pane.removeAttribute('aria-busy')
      status('已隐藏本次激活码', '如果已经提交，请检查绑定。需要新码时可重新获取。')
      draw()
    },
  })
  function close() {
    flow.stop()
    pane.removeAttribute('aria-busy')
    clearCode()
    done = false
    status()
    draw()
    window.clearTimeout(timer)
    timer = undefined
  }
  get.onclick = () => {
    if (!document.hidden && Date.now() >= nextGet) void flow.run(GET_CODE)
  }
  check.onclick = () => {
    if (!document.hidden) void flow.run(CHECK_BINDING)
  }
  cancel.onclick = () => {
    close()
    status('已取消等待', '已发出的请求无法撤回。')
    draw()
  }
  copy.onclick = async () => {
    if (!opened() || document.hidden || !code || flow.expire()) return
    const expiry = flow.until
    try {
      await navigator.clipboard.writeText(code)
      if (!opened() || expiry !== flow.until) return
      copy.querySelector('span')!.textContent = '已复制'
      note.textContent = '已复制到系统剪贴板，请只粘贴到小智控制台。'
    } catch {
      if (opened() && expiry === flow.until)
        note.textContent = '浏览器未允许复制，请在控制台手动输入上方六位数字。'
    }
  }
  el('openConsole').onclick = async (e) => {
    if (!window.xiaozhiNative) return
    e.preventDefault()
    if (!e.isTrusted || !opened()) return
    const result = await core.invoke({ op: 'open-console' })
    if (!result.ok && opened()) status('请用浏览器打开小智控制台', XIAOZHI_CONSOLE)
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (opened()) draw()
    },
    { signal: lifetime },
  )
  window.addEventListener(
    'pageshow',
    () => {
      if (opened()) draw()
    },
    { signal: lifetime },
  )
  lifetime.addEventListener('abort', close, { once: true })
  return { open: draw, close }
}
