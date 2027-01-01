// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../service.ts'
import { locale } from '../locale/view.ts'
import theme from './theme.css'
import {
  callPreferences,
  idleOptions,
  saveCallPreferences,
  watchCallPreferences,
} from '../call-preferences.ts'

export const callControls = `<div class="reportOptions">
  <label><span>显示悬浮机器人</span><input type="checkbox" id="showRobot"></label>
  <label><span>空闲保活</span><select id="callIdle">
    ${idleOptions.map((seconds) => `<option value="${seconds}">${seconds === 0 ? '不因空闲挂断' : seconds < 600 ? seconds + ' 秒' : seconds / 60 + ' 分钟'}</option>`).join('')}
  </select></label>
  <p>任务运行时暂停计时。最后一个任务结束后重新计时。</p>
  <p id="idleWarning" hidden>通话期间麦克风会保持开启，请在离开时挂断。</p>
  <label><span>收到新回执时重连</span><input type="checkbox" id="resumeOnReport"></label>
  <p>仅空闲挂断或掉线后，收到新回执会自动接通并开麦。手动挂断后不重连。</p>
  <p id="callSaveError" role="alert" hidden>设置保存失败</p>
</div>`

export const reportControls = `<div class="reportOptions">
  <style>
    .reportOptions {color:var(--fg);font-size:13px;line-height:1.6;overflow-wrap:anywhere}
    .reportOptions label {display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line);cursor:pointer}
    .reportOptions select{font:inherit;padding:6px 8px;color:inherit;background:var(--paper);border:1px solid var(--line);border-radius:8px;min-width:0;max-width:62%;margin-left:auto}
    .reportOptions input {order:1;margin:0 0 0 auto;width:16px;height:16px;flex:none;accent-color:var(--accent)}
    .reportOptions p {font-size:13px;color:var(--sub);margin:12px 0;line-height:1.6}
  </style>
  <label><input type="checkbox" id="taskReports">允许小智查询 DSH 任务回执</label>
  <label><input type="checkbox" id="localReadout">空闲时主动上报（含后台任务）</label>
  <label>回执方式<select id="reportDelivery"><option value="local">本机朗读</option><option value="xiaozhi">小智文字</option></select></label>
  <p class="fine">通话期间在本机暂存各轮脱敏回执。查询当前任务只返回当前对话，查询未读回执可包含后台任务。官方可能保存查询结果。挂断或关闭此选项会清空回执，重新开启在下次通话生效。</p>
  <p id="reportPolicy"></p>
</div>`

export function bindReportControls(root: ShadowRoot, core: XiaozhiService, lifetime: AbortSignal) {
  const el = <T extends HTMLElement>(id: string) => root.querySelector<T>('#' + id)!
  const reports = el<HTMLInputElement>('taskReports')
  const local = el<HTMLInputElement>('localReadout')
  const show = el<HTMLInputElement>('showRobot')
  const idle = el<HTMLSelectElement>('callIdle')
  const reconnect = el<HTMLInputElement>('resumeOnReport')
  function refreshCall() {
    const prefs = callPreferences()
    show.checked = prefs.floating
    reconnect.checked = prefs.reconnect && !reconnect.disabled
    idle.value = String(prefs.idleSeconds)
    el<HTMLElement>('idleWarning').hidden = prefs.idleSeconds !== 0 && prefs.idleSeconds <= 240
  }
  function save(change: Parameters<typeof saveCallPreferences>[0]) {
    const ok = saveCallPreferences(change)
    el<HTMLElement>('callSaveError').hidden = ok
    if (!ok) refreshCall()
  }
  show.onchange = () => save({ floating: show.checked })
  reconnect.onchange = () => save({ reconnect: reconnect.checked })
  idle.onchange = () => save({ idleSeconds: Number(idle.value) })
  refreshCall()
  watchCallPreferences(lifetime, refreshCall)
  const delivery = el<HTMLSelectElement>('reportDelivery')
  const policy = el<HTMLElement>('reportPolicy')
  const sync = () => {
    reports.disabled = core.taskReports.managed?.() || core.taskReports.mode() === 'custom'
    local.disabled = core.taskReports.mode() !== 'client'
    local.checked = !local.disabled && core.taskReports.localReadout()
    reconnect.disabled = !local.checked
    reconnect.checked = local.checked && callPreferences().reconnect
    reports.checked = core.taskReports.mode() === 'client'
    delivery.disabled = !local.checked
    delivery.value = core.taskReports.delivery()
    policy.hidden = delivery.disabled
    policy.textContent =
      delivery.value === 'local'
        ? '仅在本机朗读，不主动发送摘要。'
        : '自动发送脱敏文字，服务可能保存。官方未确认支持，不自动补读。'
  }
  sync()
  delivery.onchange = () => {
    core.taskReports.delivery(delivery.value === 'local' ? 'local' : 'xiaozhi')
    sync()
  }
  local.onchange = () => {
    core.taskReports.localReadout(local.checked)
    sync()
  }
  reports.onchange = () => {
    if (!reports.disabled) core.taskReports.enabled(reports.checked)
    sync()
  }
  lifetime.addEventListener('abort', core.taskReports.subscribe(sync), { once: true })
}

// The host settings page shares preferences, never a second panel or audio session.
export function mountSettings(host: HTMLElement, core: XiaozhiService, open: () => void) {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  const life = new AbortController()
  root.innerHTML = `<style>${theme}
  :host{container-type:normal;display:block;isolation:auto;font:inherit}
  section{max-width:680px;margin:auto}
  header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between}
  h2{font-size:16px;font-weight:500;margin:0}
  button{font:inherit;font-size:13px;border:1px solid var(--line);border-radius:8px;background:var(--paper);color:var(--fg);cursor:pointer;padding:6px 12px}
  button:hover{background:var(--hover)}
  </style><section class="xzPreferences"><header><h2>通话设置</h2><button type="button">打开小智客户端</button></header>${callControls}<h2>任务回执</h2>${reportControls}</section>`
  root.querySelector('button')!.onclick = open
  bindReportControls(root, core, life.signal)
  const unbind = locale.bind(root)
  return () => {
    life.abort()
    unbind()
    root.replaceChildren()
  }
}
