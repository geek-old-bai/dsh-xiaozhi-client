// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { callControls, reportControls } from './report-settings.ts'
import { updatePane } from './updates.ts'
import { icon } from './icons.ts'
import { attachCall } from './call.ts'
import { activationTemplate } from './activation-panel.ts'
import { officialTemplate, attachOfficial } from './official-panel.ts'
import type { XiaozhiService } from '../service.ts'
import type { NativeBridge } from '../native.ts'
import type { Status } from '../device/session.ts'
import type { DevicePort } from '../device/port.ts'

export const deviceDialog = ` <dialog id="device" aria-labelledby="deviceTitle">
  <div class="line"><h2 id="deviceTitle">小智设备</h2><button id="close" aria-label="关闭设备窗口">${icon('close')}</button></div>
  <div class="device-modes" role="group" aria-label="小智设备设置">
    <button id="localTab" aria-pressed="true" aria-controls="localPane">本机测试</button>
    <button id="activationTab" aria-pressed="false" aria-controls="activationPane">设备激活</button>
    <button id="callTab" aria-pressed="false" aria-controls="callPane">通话设置</button>
    <button id="reportsTab" aria-pressed="false" aria-controls="reportsPane">任务回执</button>
    <button id="officialTab" aria-pressed="false" aria-controls="officialPane">官方 OTA</button>
    <button id="updatesTab" aria-pressed="false" aria-controls="updatesPane">版本更新</button>
  </div>
  <section id="localPane" aria-labelledby="localTab">
  <p id="state">检查本机语音和设备接口，不录音，不连接官方服务。</p>
  <section class="trace">
   <div class="line"><strong>DSH 本机自检</strong><button id="check">运行自检</button></div>
   <p id="voiceVersions" class="fine"></p>

   <p id="report" role="status">可检查离线语音、设备通话和模型下载通道。</p>
   <p id="voiceReport" role="status" hidden></p>
  </section>
  <section class="external">
   <div class="line"><strong>本机 OTA 连接</strong><button id="link" hidden>连接</button></div>
   <div id="localFields">
    <label>本机 OTA 地址<input id="localOta" type="url" spellcheck="false" autocomplete="off" maxlength="90" placeholder="http://127.0.0.1:8003/xiaozhi/ota/"></label>
    <label>WebSocket 端口（可选）<input id="localWsPort" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="默认和 OTA 端口相同"></label>
   </div>
   <p id="endpoint" role="status">已有本机服务时填写。仅支持回环地址。</p>
   <button id="sendVoice" hidden>说一句给本机服务</button>
  </section>
  <p class="fine">本机语音测试只发送到指定的回环服务。</p>
  </section>
  ${activationTemplate}
  ${officialTemplate}
  <section id="callPane" aria-labelledby="callTab" hidden>${callControls}</section>
  <section id="reportsPane" aria-labelledby="reportsTab" hidden>${reportControls}</section>
  ${updatePane}
 </dialog>
`
export function attachDevice(root: ShadowRoot, core: XiaozhiService, signal: AbortSignal) {
  const { invoke, checkVoiceRoutes } = core
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const dialog = el<HTMLDialogElement>('#device'),
    link = el<HTMLButtonElement>('#link')
  const check = el<HTMLButtonElement>('#check'),
    endpoint = el('#endpoint')

  el('#voiceVersions').textContent = '基础插件 ' + core.version + ' · 语音接口 ' + core.revision
  el('#updatesTab').before(el('#localTab'))
  const ota = el<HTMLInputElement>('#localOta'),
    wsPort = el<HTMLInputElement>('#localWsPort')
  let local: DevicePort | undefined
  let preset = false,
    configured = false,
    connected = false,
    checking = false
  function state(status: Status) {
    connected = status.phase === 'ready'
    ota.disabled = wsPort.disabled = !['offline', 'error'].includes(status.phase)
    link.textContent = connected ? '断开' : '连接'
    link.disabled = !['ready', 'offline', 'error'].includes(status.phase)
    el('#dot').dataset.online = String(connected)
    el('#network').textContent = connected ? '小智已连接' : status.phase === 'error' ? '连接中断' : '小智设备'
    el('#sendVoice').hidden = !connected
    if (configured) {
      const a = status.format
      endpoint.textContent =
        status.message + (a ? ' · Opus 单声道 · ' + a.sampleRate + ' Hz · ' + a.frameMs + ' ms' : '')
    }
  }
  window.addEventListener(
    'xiaozhi:device',
    (e) => {
      if (e.detail.type === 'state') state(e.detail)
    },
    { signal },
  )
  function fields() {
    configured = preset || !!ota.value.trim()
    link.hidden = !configured
    el('#localFields').hidden = preset
  }
  ota.oninput = fields
  void invoke({ op: 'info' }).then((info) => {
    if (signal.aborted) return
    preset = !!info.configured
    fields()
    if (info.status) state(info.status)
  })
  const perform: NativeBridge = async (call) => {
    if (preset) return invoke(call)
    if (call.op === 'disconnect') {
      const previous = local
      local = undefined
      await previous?.disconnect()
      return { ok: true, status: { type: 'state', phase: 'offline', message: '已断开' } }
    }
    if (call.op === 'connect') {
      const port = wsPort.value.trim()
      if (port && (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535))
        return { ok: false, message: '请输入 1 到 65535 之间的端口。' }
      const device = (local = core.createPort((event) => {
        if (signal.aborted || local !== device) return
        const detail =
          event.type === 'ended'
            ? { type: 'state' as const, phase: 'offline' as const, message: '本机服务已结束通话。' }
            : event
        window.dispatchEvent(new CustomEvent('xiaozhi:device', { detail }))
      }))
      return device.connect({
        kind: 'local',
        ota: ota.value.trim(),
        ...(port ? { wsPort: Number(port) } : {}),
      })
    }
    if (!local || call.op === 'info' || call.op === 'open-console') return { ok: false }
    return local.send(call.op, call.op === 'opus' ? call.data : undefined)
  }

  const endCall = attachCall(root, core, signal, () => {}, perform)
  attachOfficial(root, signal, endCall, core)
  el('#connection').onclick = () => {
    dialog.showModal()
    el(
      root.querySelector<HTMLElement>('.desk')?.dataset.server === 'selfHosted'
        ? '#reportsTab'
        : '#activationTab',
    ).click()
  }
  el('#close').onclick = () => dialog.close()
  link.onclick = async () => {
    link.disabled = true
    ota.disabled = wsPort.disabled = true
    if (connected) endCall()
    else endpoint.textContent = '正在连接本机服务…'
    const result = await perform({ op: connected ? 'disconnect' : 'connect' })
    if (signal.aborted) return
    if (result.status) state(result.status)
    else {
      endpoint.textContent = result.message ?? '无法连接本机小智，请检查地址和端口。'
      ota.disabled = wsPort.disabled = false
      link.disabled = false
    }
  }
  check.onclick = async () => {
    if (checking) return
    check.disabled = checking = true

    const voiceReport = el('#voiceReport')
    voiceReport.hidden = false
    voiceReport.textContent = '正在核对本机语音接口…'
    const availability = await checkVoiceRoutes(signal, { desktopState: true })
    if (signal.aborted) return
    voiceReport.dataset.result = availability.ok ? 'ready' : 'error'
    voiceReport.textContent = availability.message
    check.disabled = checking = false
    check.textContent = '重新自检'
  }
  signal.addEventListener(
    'abort',
    () => {
      if (configured) void perform({ op: 'disconnect' })
    },
    { once: true },
  )
  return endCall
}
