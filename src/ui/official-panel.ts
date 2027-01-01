// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { attachActivation } from './activation-panel.ts'
import type { XiaozhiService } from '../service.ts'
import { describeOfficial, failures, OFFICIAL_OTA, type OfficialResult } from '../official-contract.ts'

export const officialTemplate = `
<section id="officialPane" aria-labelledby="officialTab" hidden>
  <label><input type="checkbox" id="taskReports">允许小智查询 DSH 任务回执</label>
  <label><input type="checkbox" id="localReadout">空闲时用本机声音朗读 DSH 回执（含后台任务）</label>
  <p class="fine">通话期间在本机暂存各轮脱敏回执。查询当前任务只返回当前对话，查询未读回执可包含后台任务。官方可能保存查询结果。挂断或关闭此选项会清空回执，重新开启在下次通话生效。</p>
  <div class="ota-origin"><span>官方配置接口</span><code>api.tenclass.net</code></div>
  <section class="ota-result" id="officialResult" data-state="initial" role="status" aria-live="polite">
    <div class="ota-heading">
      <span class="ota-dot" aria-hidden="true"></span><strong id="officialPhase">尚未查询</strong>
      <span id="officialHttp"></span>
    </div>
    <p id="officialCopy">点击下方按钮，检查官方服务是否返回小智设备配置。</p>
    <button id="goActivate" type="button" hidden>前往设备激活 →</button>
    <dl id="officialFields" hidden></dl>
    <p id="officialTime" hidden></p>
  </section>
  <p id="officialPrivacy">仅发送独立生成的模拟设备标识、型号、版本和协议能力。不录音、不绑定账号、不下载固件。</p>
  <button id="officialStart" type="button">测试官方 OTA</button>
  <div id="officialConsent" hidden>
    <p id="officialQuestion">本次将联网查询一次，是否继续？</p>
    <div class="ota-actions">
      <button id="officialBack" type="button">取消</button>
      <button id="officialConfirm" type="button" aria-describedby="officialQuestion officialPrivacy">确认查询一次</button>
    </div>
  </div>
  <button id="officialCancel" type="button" hidden>取消查询</button>
</section>
`

export function attachOfficial(
  root: ShadowRoot,
  lifetime: AbortSignal,
  stopCall: () => void,
  core: XiaozhiService,
) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!
  const button = (id: string) => el<HTMLButtonElement>(id)
  const dialog = el<HTMLDialogElement>('device')
  const official = el('officialPane')
  const reports = el<HTMLInputElement>('taskReports')
  const local = el<HTMLInputElement>('localReadout')
  const sync = () => {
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
  const activation = attachActivation(root, lifetime, core)
  const goActivate = button('goActivate')
  const phase = el('officialPhase'),
    copy = el('officialCopy'),
    http = el('officialHttp')
  const fields = el('officialFields'),
    time = el('officialTime'),
    result = el('officialResult')
  const start = button('officialStart'),
    confirm = button('officialConfirm'),
    consent = el('officialConsent'),
    cancel = button('officialCancel')
  let task: AbortController | undefined
  const domain = official.querySelector('code')!
  domain.textContent = new URL(OFFICIAL_OTA).hostname
  domain.title = OFFICIAL_OTA
  function clear() {
    goActivate.hidden = true
    fields.replaceChildren()
    fields.hidden = time.hidden = true
    http.textContent = ''
    time.textContent = ''
  }
  function reset() {
    task?.abort()
    task = undefined
    start.hidden = false
    start.disabled = false
    consent.hidden = cancel.hidden = true
    result.removeAttribute('aria-busy')
  }
  function field(label: string, value: string) {
    const term = document.createElement('dt')
    const body = document.createElement('dd')
    term.textContent = label
    body.textContent = value
    fields.append(term, body)
  }
  function render(report: OfficialResult | null, cached = false) {
    clear()
    if (!report) {
      result.dataset.state = 'initial'
      phase.textContent = '尚未查询'
      copy.textContent = '这里检查官方服务返回的设备配置。打开本页不会连接外网。'
      return
    }
    result.dataset.state = report.state
    phase.textContent = {
      failed: '查询未完成',
      'activation-required': '设备待激活',
      configured: '已收到通信配置',
      'configuration-only': '已收到基础配置',
    }[report.state]
    copy.textContent = describeOfficial(report)
    if (report.httpStatus !== null) http.textContent = 'HTTP ' + report.httpStatus
    if (report.state !== 'failed') {
      const { activation, mqtt, websocket, firmware, serverTime } = report.config
      goActivate.hidden = report.state !== 'activation-required'
      copy.textContent =
        activation !== 'none'
          ? '前往「设备激活」获取六位码，再到小智控制台添加设备。'
          : describeOfficial(report)
      field('MQTT', { available: '已返回地址', incomplete: '配置不完整', absent: '未返回' }[mqtt])
      field(
        'WebSocket',
        { wss: '已返回 WSS 地址', ws: '已返回 WS 地址', incomplete: '配置不完整', absent: '未返回' }[
          websocket
        ],
      )
      field('服务器时间', serverTime ? '已返回' : '未返回')
      field(
        '固件',
        { offered: '有地址，未下载', 'no-download': '未提供下载地址', absent: '未返回' }[firmware],
      )
      fields.hidden = false
    }
    const when = new Date(report.checkedAt).toLocaleString('zh-CN', { hour12: false })
    time.textContent =
      (cached ? '上次查询' : '本次查询') + ' · ' + when + ' · ' + report.elapsedMs + ' 毫秒'
    time.hidden = report.state === 'failed' && report.reason === 'busy'
  }
  async function run(live: boolean) {
    if (task || official.hidden || !dialog.open || lifetime.aborted) return
    const job = (task = new AbortController())
    const signal = AbortSignal.any([job.signal, lifetime, AbortSignal.timeout(16000)])
    consent.hidden = true
    cancel.hidden = !live
    start.hidden = live
    start.disabled = true
    result.setAttribute('aria-busy', 'true')
    clear()
    result.dataset.state = 'loading'
    phase.textContent = live ? '正在查询官方 OTA…' : '读取上次结果…'
    copy.textContent = live ? '等待官方服务返回配置。' : '只读取本机的脱敏记录。'
    try {
      const record = await (live ? core.ota.check(signal) : core.ota.last(signal))
      if (task !== job || lifetime.aborted) return
      signal.throwIfAborted()
      render(record, !live)
    } catch {
      if (task !== job || lifetime.aborted) return
      clear()
      result.dataset.state = 'failed'
      phase.textContent = '查询不可用'
      copy.textContent = signal.aborted ? failures.timeout : failures.unavailable
    } finally {
      if (task === job) reset()
    }
  }
  type Pane = 'local' | 'official' | 'activation' | 'updates'
  function switchPane(next: Pane) {
    if (!el(next + 'Pane').hidden) return
    reset()
    if (next === 'activation' || next === 'official') stopCall()

    for (const name of ['local', 'official', 'activation', 'updates']) {
      el(name + 'Pane').hidden = next !== name
      button(name + 'Tab').setAttribute('aria-pressed', String(next === name))
    }
    dialog.scrollTop = 0
    if (next === 'activation') activation.open()
    else activation.close()
    if (next === 'official') void run(false)
  }
  button('updatesTab').onclick = () => switchPane('updates')
  button('localTab').onclick = () => switchPane('local')
  button('officialTab').onclick = () => switchPane('official')
  button('activationTab').onclick = () => switchPane('activation')
  goActivate.onclick = () => {
    switchPane('activation')
    button('activationTab').focus()
  }
  start.onclick = () => {
    if (task || !dialog.open || official.hidden) return
    start.hidden = true
    consent.hidden = false
    button('officialBack').focus()
  }
  button('officialBack').onclick = () => {
    reset()
    start.focus()
  }
  confirm.onclick = () => {
    if (!consent.hidden && !document.hidden) void run(true)
  }
  cancel.onclick = () => {
    reset()
    clear()
    result.dataset.state = 'initial'
    phase.textContent = '已取消'
    copy.textContent = '已停止等待本次查询。'
    start.focus()
  }
  const leave = () => switchPane('local')
  dialog.addEventListener('close', leave, { signal: lifetime })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden && !official.hidden) leave()
    },
    { signal: lifetime },
  )
  window.addEventListener('pagehide', leave, { signal: lifetime })
  lifetime.addEventListener('abort', reset, { once: true })
}
