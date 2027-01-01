// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../service.ts'
import { failures } from '../official-contract.ts'
import {
  GET_CODE,
  CHECK_BINDING,
  displayMs,
  refreshMs,
  verifyMs,
  XIAOZHI_CONSOLE,
  type ActivationOperation,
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
    until = 0,
    nextGet = 0,
    nextCheck = 0
  let job: AbortController | undefined, timer: number | undefined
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
    until = 0
    copy.querySelector('span')!.textContent = '复制激活码'
    note.textContent = initialNote
  }
  function countdown(ms: number) {
    const seconds = Math.ceil(ms / 1000)
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  }
  function draw() {
    const now = Date.now()
    if (nextGet <= now) nextGet = 0
    if (nextCheck <= now) nextCheck = 0
    if (code && now >= until) {
      clearCode()
      if (!job) status('已隐藏本次激活码', '如果已经提交，请检查绑定。需要新码时可重新获取。')
    }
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
    get.disabled = now < nextGet || !!job
    check.disabled = now < nextCheck || !!job
    get.hidden = !!job
    copy.hidden = !visible || !!job
    cancel.hidden = !job
    check.hidden = !!job
    check.textContent =
      (done ? '再次检查' : code ? '已提交，检查绑定' : '检查绑定状态') +
      (now < nextCheck ? ' · ' + Math.ceil((nextCheck - now) / 1000) + ' 秒' : '')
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
  function render(reply: ActivationReply, checking: boolean) {
    if (reply.state === 'failed') {
      status('本次操作未完成', failures[reply.reason], 'error')
      return
    }
    if (reply.state === 'pending') {
      status('仍在等待绑定', '请在官方控制台提交设备码。若已提交，可稍后再检查。')
      return
    }
    const changed = reply.state === 'code' && !!code && code !== reply.code
    clearCode()
    done = false
    if (reply.state === 'code') {
      code = reply.code
      until = Date.now() + displayMs
      nextGet = Date.now() + refreshMs
      note.textContent = '请在小智控制台输入这六位数字。如提示验证码已失效，请重新获取。'
      status(
        checking ? (changed ? '仍待绑定，激活码已更新' : '仍在等待绑定') : '',
        checking ? '请使用当前显示的六位码，提交后再检查。' : '',
      )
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
  async function run(action: ActivationOperation) {
    const checking = action === CHECK_BINDING
    if (!opened() || document.hidden || job || Date.now() < (checking ? nextCheck : nextGet)) return
    const task = (job = new AbortController())
    const signal = AbortSignal.any([task.signal, lifetime, AbortSignal.timeout(checking ? 36000 : 16000)])
    if (checking) nextCheck = Date.now() + verifyMs
    else {
      clearCode()
      nextGet = Date.now() + refreshMs
    }
    status(checking ? '正在检查绑定…' : '正在获取激活码…', '可取消等待，不会自动重试。')
    pane.setAttribute('aria-busy', 'true')
    draw()
    try {
      const data = await core.ota.activation(action, signal)
      if (task !== job || !opened()) return
      signal.throwIfAborted()
      render(data, checking)
    } catch {
      if (task === job && opened())
        status('本次操作未完成', signal.aborted ? failures.timeout : failures.unavailable, 'error')
    } finally {
      if (task === job) {
        job = undefined
        pane.removeAttribute('aria-busy')
        draw()
      }
    }
  }
  function stop() {
    job?.abort()
    job = undefined
    pane.removeAttribute('aria-busy')
  }
  function close() {
    stop()
    clearCode()
    done = false
    status()
    draw()
    window.clearTimeout(timer)
    timer = undefined
  }
  get.onclick = () => void run(GET_CODE)
  check.onclick = () => void run(CHECK_BINDING)
  cancel.onclick = () => {
    stop()
    status('已取消等待', '已发出的请求无法撤回。')
    draw()
  }
  copy.onclick = async () => {
    if (!opened() || document.hidden || !code || Date.now() >= until || job) return
    const expiry = until
    try {
      await navigator.clipboard.writeText(code)
      if (!opened() || expiry !== until) return
      copy.querySelector('span')!.textContent = '已复制'
      note.textContent = '已复制到系统剪贴板，请只粘贴到小智控制台。'
    } catch {
      if (opened() && expiry === until)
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
