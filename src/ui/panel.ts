// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { PanelContext, PanelOptions, VoicePhase } from '../../types/ui.d.ts'
import type { XiaozhiService } from '../service.ts'
import { switcher, bindServer } from './server.ts'
import { bindUpdates } from './updates.ts'
import { deviceDialog, attachDevice } from './device.ts'
import { audioEntry, audioBanner, audioDialog, attachAudioSettings } from './audio/settings.ts'
import { icon } from './icons.ts'
import { renderCaption } from './chat/tool-caption.ts'
import { chatBody } from './chat/shell.ts'
import base from './panel.css'
import chat from './chat/panel.css'
import standalone from './standalone.css'
import theme from './theme.css'
import { locale } from '../locale/view.ts'

const phases: Record<VoicePhase, string> = {
  idle: '未连接',
  preparing: '准备中',
  connecting: '正在连接',
  permission: '等待麦克风权限',
  ready: '正在听',
  hearing: '正在听你说',
  waiting: '等待回复',
  speaking: '小智正在说话',
}

// Same standalone chat structure, control IDs, icons and theme as the DSH extension.
const template = `<style>${base}${chat}${theme}${standalone}
:host{display:block;width:100%;height:100%;min-height:0}
#chatPanel [hidden],.desk [hidden]{display:none!important}
#chatPanel .chatTools:empty{display:none}
#chatReceipts{margin:6px 0;padding:8px 12px;background:var(--soft);color:var(--fg);font-size:13px;border-radius:10px}
</style>
<section class="desk" data-stage="ready" data-ready="true" data-view="default" data-skin="dsh" data-chat="xiaozhi" aria-label="小智客户端">
<div class="wrap">
<header class="head">
  <div class="chatChannels" role="group" aria-label="对话对象"><button id="chatXiao" aria-haspopup="dialog" title="切换服务">${icon('device', 17)}<span>小智官方</span>${icon('chevron', 12)}</button></div>
  <p id="chatStatus" role="status"></p>
  <div class="tools">
    <button id="chatClear" title="清空当前列表" aria-label="清空当前列表">${icon('broom', 17)}</button>
    <button id="connection" title="设备激活与连接自检" aria-label="小智设备" aria-haspopup="dialog">${icon('device', 17)}<i id="dot"></i><span id="network">小智设备</span></button>
    ${audioEntry}
  </div>
</header>
${audioBanner}
<div class="layout">
<section id="chatPanel" aria-label="聊天" data-empty="true">
  ${chatBody()}
  <div id="chatExamples" aria-label="试试这些问题"></div>
</section></div></div>
${switcher}${deviceDialog}${audioDialog}
</section>`

export function defaultPanel(
  root: ShadowRoot,
  panel: PanelContext,
  options: PanelOptions,
  core: XiaozhiService,
) {
  root.innerHTML = template
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const button = (name: string) => el<HTMLButtonElement>('#' + name)
  const desk = el('.desk'),
    { signal } = panel
  const privacy = el('#chatPrivacy')
  const original = privacy.textContent
  const sync = () => {
    if (options.slots?.footer) return
    const hosted = panel.snapshot().server.kind === 'selfHosted'
    let hint = ''
    if (core.taskReports.mode() === 'client') {
      hint = !core.taskReports.localReadout()
        ? '回执仅在小智查询时发送。'
        : core.taskReports.delivery(undefined, panel.snapshot().server.kind) === 'local'
          ? '仅在本机朗读，不主动发送摘要。'
          : hosted
            ? '回执摘要将发送至自建服务。'
            : '自动发送脱敏回执，官方未确认支持。'
    }
    privacy.textContent =
      locale.text(hosted ? '文字和语音发往自建服务。' : (original ?? '')) +
      (hint ? ' ' + locale.text(hint) : '')
  }
  sync()
  signal.addEventListener('abort', locale.subscribe(sync), { once: true })
  signal.addEventListener('abort', core.taskReports.subscribe(sync), { once: true })
  if (options.accent) desk.style.setProperty('--accent', options.accent)
  if (options.title) el('#chatXiao span').textContent = options.title
  const hidden = new Set(options.hidden)
  button('connection').hidden = hidden.has('binding')
  button('voiceSettings').hidden = hidden.has('settings')
  const endLocal = attachDevice(root, core, signal)
  bindUpdates(root, panel, core)
  attachAudioSettings(root, core, signal, endLocal)
  const controls = {
    start: button('chatVoice'),
    hangup: button('chatEnd'),
    interrupt: button('chatBreak'),
    wake: button('chatWake'),
  }
  for (const key of ['start', 'hangup', 'interrupt', 'wake'] as const) {
    if (options.labels?.[key])
      (controls[key].querySelector('span') ?? controls[key]).textContent = options.labels[key]
    controls[key].onclick = () => void panel[key]()
  }
  if (options.labels?.getCode) button('getCode').textContent = options.labels.getCode
  if (options.labels?.verify) button('verifyBinding').textContent = options.labels.verify
  const input = el<HTMLTextAreaElement>('#chatInput'),
    form = el<HTMLFormElement>('#chatForm')
  const send = button('chatSend'),
    examples = el('#chatExamples'),
    scroll = el('#chatScroll'),
    messages = el('#chatList')
  bindServer(root, panel, options)
  button('chatActivate').onclick = () => button('connection').click()
  const clear = el('#chatClearNote')
  button('chatClear').onclick = () => {
    clear.hidden = false
  }
  button('chatKeep').onclick = () => {
    clear.hidden = true
  }
  button('chatConfirmClear').onclick = () => {
    clear.hidden = true
    panel.clearHistory()
  }
  const toggle = button('draftToggle')
  let draftOpen = false
  function showComposer(selfHosted: boolean) {
    el('#draftBar').hidden = selfHosted || hidden.has('text')
    form.hidden = hidden.has('text') || (!selfHosted && !draftOpen)
    toggle.setAttribute('aria-expanded', String(draftOpen))
    send.hidden = !selfHosted
  }
  toggle.onclick = () => {
    draftOpen = !draftOpen
    showComposer(false)
    if (draftOpen) input.focus()
  }
  root.addEventListener(
    'keydown',
    (e) => {
      if (
        !(e instanceof KeyboardEvent) ||
        e.key !== 'Escape' ||
        e.isComposing ||
        e.defaultPrevented ||
        root.querySelector('dialog[open]')
      )
        return
      if (!clear.hidden) {
        clear.hidden = true
        button('chatClear').focus()
      } else if (draftOpen && !toggle.parentElement!.hidden) {
        toggle.click()
        toggle.focus()
      } else if (!controls.interrupt.hidden) panel.interrupt()
      else return
      e.preventDefault()
      e.stopPropagation()
    },
    { signal },
  )
  messages.hidden = hidden.has('transcript')
  let submitting = false
  function count() {
    el('#chatCount').textContent = input.value.length + ' / 120'
    send.disabled =
      submitting || input.disabled || !input.value.trim() || panel.snapshot().server.kind !== 'selfHosted'
  }
  input.oninput = count
  input.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !send.disabled) {
      event.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (send.disabled) return
    const draft = input.value
    submitting = true
    count()
    try {
      if ((await panel.send(draft)) && input.value === draft) input.value = ''
    } finally {
      submitting = false
      if (!signal.aborted) count()
    }
  }
  for (const text of ['陪我练习英语口语', '讲一个关于星星的故事', '给我安排今天的学习']) {
    const b = document.createElement('button')
    b.textContent = text
    b.onclick = () => {
      if (input.value.trim()) {
        input.focus()
        return
      }
      input.value = locale.text(text)
      count()
      input.focus()
    }
    examples.append(b)
  }
  messages.dataset.toolCaptions = 'native'
  let latest: ReturnType<PanelContext['snapshot']> | undefined
  panel.subscribe((s) => {
    const idle = s.phase === 'idle',
      busy = s.binding === 'checking'
    const hosted = s.server.kind === 'selfHosted'
    const voice = button('voiceSettings')
    voice.disabled = !idle || busy
    voice.title = voice.disabled ? '断开通话后可修改语音设置' : '语音设置'
    voice.setAttribute('aria-label', voice.title)
    desk.dataset.server = s.server.kind
    showComposer(hosted)
    examples.hidden =
      !hosted || !idle || form.hidden || !!(s.history.length || s.userText || s.assistantText)
    el('#chatIntro').hidden = !idle
    if (latest?.server !== s.server) {
      sync()
      input.placeholder = hosted ? '输入文字，按回车发送' : '本机草稿，暂不能发送…'
      input.setAttribute('aria-label', input.placeholder)
    }
    desk.dataset.cloud = idle ? 'off' : s.phase
    el('#chatTask').hidden = idle || !s.taskRunning
    el('#chatReceipts').hidden = !s.unreadReports
    el('#chatReceipts b').textContent = String(s.unreadReports ?? 0)
    const paused = s.inputPaused && s.phase === 'ready'
    const status = paused
      ? s.inputDelayed
        ? '收音暂停，正在重试'
        : '正在核实桌面，已暂停收音'
      : s.localReading
        ? '本机正在朗读 DSH 回执'
        : s.typed && s.phase === 'ready'
          ? '文字会话'
          : s.armed && s.phase === 'ready'
            ? '待唤醒'
            : phases[s.phase]
    el('#chatStatus').textContent = status
    el('#chatGreeting').textContent = idle ? '你好，我是小智' : status
    el('#chatHint').textContent =
      paused && s.inputDelayed
        ? '请回到 DSH 主窗口。若仍未恢复，请打开「小智设备 → 本机测试」运行自检。'
        : s.message ||
          (!paused && s.armed && s.phase === 'ready' && el('#wakeBanner').hidden
            ? '请说“' + s.word + '”，或点按唤醒。'
            : '')
    el('#chatHint').hidden = !el('#chatHint').textContent
    button('chatActivate').hidden = hidden.has('binding') || !s.message.includes('设备绑定')
    controls.start.hidden = !idle && !(s.typed && s.phase === 'ready')
    controls.start.disabled = busy
    controls.hangup.hidden = idle && !s.awaitingReport
    controls.hangup.textContent = s.awaitingReport ? '取消重连' : (options.labels?.hangup ?? '断开')
    controls.wake.hidden = !!paused || s.typed || s.phase !== 'ready' || !s.armed
    controls.interrupt.hidden = !s.localReading && s.phase !== 'waiting' && s.phase !== 'speaking'
    input.disabled = busy || !(idle || s.phase === 'ready')
    count()
    if (
      latest?.phase === s.phase &&
      latest?.server === s.server &&
      latest.history === s.history &&
      latest.userText === s.userText &&
      latest.assistantText === s.assistantText
    )
      return
    const follow =
      scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 32 || latest?.history !== s.history
    latest = s
    let index = 0
    for (const turn of [...s.history, s]) {
      for (const key of ['userText', 'assistantText'] as const) {
        if (!turn[key]) continue
        const row = messages.children[index++] ?? messages.appendChild(document.createElement('div'))
        if (!row.children.length) row.append(document.createElement('small'), document.createElement('p'))
        row.className = 'chatItem'
        row.setAttribute('data-role', key === 'userText' ? 'me' : 'answer')
        row.children[0].textContent = key === 'userText' ? '我' : '小智'
        if (key === 'assistantText') {
          renderCaption(
            row,
            turn[key],
            turn === s && ['waiting', 'speaking'].includes(s.phase),
            locale.text,
          )
        } else {
          row.querySelector('details[data-xz-tools]')?.remove()
          const body = row.querySelector('p')!
          body.hidden = false
          if (body.textContent !== turn[key]) body.textContent = turn[key]
        }
      }
    }
    while (messages.childElementCount > index) messages.lastElementChild!.remove()
    el('#chatPanel').dataset.empty = String(index === 0 || messages.hidden)
    el('#chatWelcome').hidden = !!index && !messages.hidden
    button('chatClear').hidden = !index || messages.hidden
    if (!index) clear.hidden = true
    if (follow) scroll.scrollTop = scroll.scrollHeight
  })
  const slots = { header: '.chatChannels', controls: '.chatTools', footer: '#chatPrivacy' }
  for (const name of ['header', 'controls', 'footer'] as const) {
    const render = options.slots?.[name]
    if (!render) continue
    const slot = el(slots[name])
    slot.dataset.i18nSkip = 'true'
    slot.replaceChildren()
    const dispose = render(slot, panel)
    if (dispose) signal.addEventListener('abort', dispose, { once: true })
  }
  if (options.title && !options.slots?.header) el('#chatXiao').dataset.i18nSkip = 'true'
  for (const key of ['start', 'wake', 'hangup', 'interrupt'] as const)
    if (options.labels?.[key]) controls[key].dataset.i18nSkip = 'true'
  if (options.labels?.getCode) button('getCode').dataset.i18nSkip = 'true'
  if (options.labels?.verify) button('verifyBinding').dataset.i18nSkip = 'true'
  signal.addEventListener(
    'abort',
    locale.subscribe(() => {
      const s = panel.snapshot()
      const replies = [...s.history, s].filter((turn) => turn.assistantText)
      messages.querySelectorAll('.chatItem[data-role="answer"]').forEach((row, i) => {
        const turn = replies[i]
        if (turn)
          renderCaption(
            row,
            turn.assistantText,
            turn === s && ['waiting', 'speaking'].includes(s.phase),
            locale.text,
          )
      })
    }),
    { once: true },
  )
  signal.addEventListener('abort', locale.bind(root), { once: true })
}
