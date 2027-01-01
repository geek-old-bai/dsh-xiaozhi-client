// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../service.ts'
import { locale } from '../locale/view.ts'
import theme from './theme.css'

export const reportControls = `<div class="reportOptions">
  <style>
    .reportOptions {color:var(--fg);font-size:13px;line-height:1.6;overflow-wrap:anywhere}
    .reportOptions label {display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line);cursor:pointer}
    .reportOptions input {order:1;margin:0 0 0 auto;width:16px;height:16px;flex:none;accent-color:var(--accent)}
    .reportOptions p {font-size:13px;color:var(--sub);margin:12px 0;line-height:1.6}
  </style>
  <label><input type="checkbox" id="taskReports">允许小智查询 DSH 任务回执</label>
  <label><input type="checkbox" id="localReadout">空闲时朗读 DSH 回执（含后台任务）</label>
  <p class="fine">通话期间在本机暂存各轮脱敏回执。查询当前任务只返回当前对话，查询未读回执可包含后台任务。官方可能保存查询结果。挂断或关闭此选项会清空回执，重新开启在下次通话生效。</p>
  <p>官方通话由本机朗读。自建服务会收到脱敏摘要并写入对话历史。</p>
</div>`

export function bindReportControls(root: ShadowRoot, core: XiaozhiService, lifetime: AbortSignal) {
  const el = <T extends HTMLElement>(id: string) => root.querySelector<T>('#' + id)!
  const reports = el<HTMLInputElement>('taskReports')
  const local = el<HTMLInputElement>('localReadout')
  const sync = () => {
    reports.disabled = core.taskReports.mode() === 'custom'
    local.disabled = core.taskReports.mode() !== 'client'
    local.checked = !local.disabled && core.taskReports.localReadout()
    reports.checked = core.taskReports.mode() === 'client'
  }
  sync()
  local.onchange = () => {
    core.taskReports.localReadout(local.checked)
    sync()
  }
  reports.onchange = () => {
    core.taskReports.enabled(reports.checked)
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
  </style><section class="xzPreferences"><header><h2>任务回执</h2><button type="button">打开小智客户端</button></header>${reportControls}</section>`
  root.querySelector('button')!.onclick = open
  bindReportControls(root, core, life.signal)
  const unbind = locale.bind(root)
  return () => {
    life.abort()
    unbind()
    root.replaceChildren()
  }
}
