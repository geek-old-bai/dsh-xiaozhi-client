// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { PanelContext, PanelState } from '../../types/ui.d.ts'
import { locale } from '../locale/view.ts'
import { icon } from './icons.ts'
import styles from './call-robot.css'

import { face } from './robot.ts'
import { callPreferences, watchCallPreferences } from '../call-preferences.ts'

function pose(s: Readonly<PanelState>) {
  if (s.phase === 'idle') return ['offline', s.awaitingReport ? '等待回执 · 点击连接' : '未连接 · 点击连接']
  if (s.localReading) return ['speaking', '本机正在朗读 DSH 回执']
  if (s.phase === 'permission') return ['joining', '等待麦克风权限']
  if (s.phase === 'preparing') return ['joining', '准备中']
  if (s.phase === 'connecting') return ['joining', '正在连接']
  if (s.phase === 'waiting') return ['thinking', '等待回复']
  if (s.phase === 'speaking') return ['speaking', '小智正在说话']
  if (s.phase === 'hearing') return ['hearing', '正在听你说']
  if (s.typed) return ['ready', '文字会话']
  if (s.inputPaused) return ['joining', s.inputDelayed ? '收音暂停，正在重试' : '正在核实桌面，已暂停收音']
  return s.armed ? ['asleep', '待唤醒'] : ['ready', '对话中，可直接说话']
}

const key = 'dsh-xiaozhi-client.robot-position.v1'
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

function mountRobot(panel: PanelContext, open?: () => void) {
  const host = document.createElement('div')
  host.dataset.xiaozhiCall = 'floating'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${styles}</style>
    <button id="face" aria-expanded="false" aria-controls="controls">${face}<span></span></button>
    <div id="task" role="status" hidden><b></b><small></small></div>
    <section id="controls" hidden><strong role="status"></strong><small hidden></small>
      <div><button id="open"></button><button id="action"></button><button id="end"></button></div>
    </section>`
  const button = (id: string) => root.querySelector<HTMLButtonElement>('#' + id)!
  const handle = button('face'),
    action = button('action'),
    menu = root.querySelector('section')!
  const task = root.querySelector<HTMLElement>('#task')!
  const status = root.querySelector('strong')!,
    detail = menu.querySelector('small')!
  const bot = root.querySelector('svg')!
  const life = new AbortController()
  const { signal } = life
  let point: { x: number; y: number } | undefined
  try {
    const p = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
      point = p
  } catch {}
  function place() {
    const x = clamp(point ? point.x * innerWidth : innerWidth - 82, 10, innerWidth - 68)
    const y = clamp(
      point
        ? point.y * innerHeight
        : host.hasAttribute('data-panel')
          ? 72
          : innerHeight - (innerWidth < 560 || panel.snapshot().typed ? 315 : 220),
      38,
      innerHeight - 68,
    )
    host.style.left = Math.round(x) + 'px'
    host.style.top = Math.round(y) + 'px'
    const left = x + 29 < innerWidth / 2
    host.toggleAttribute('data-left', left)
    task.style.maxWidth = Math.max(80, Math.min(236, (left ? innerWidth - x - 66 : x - 8) - 34)) + 'px'
    const top = clamp(29, task.offsetHeight / 2 - y + 6, innerHeight - y - task.offsetHeight / 2 - 6)
    task.style.top = top + 'px'
    host.toggleAttribute('data-below', y < innerHeight / 2)
    if (!menu.hidden) menu.style.right = clamp(0, x + 68 - innerWidth, x + 48 - menu.offsetWidth) + 'px'
  }
  let drag: { id: number; x: number; y: number; left: number; top: number } | undefined
  let moved = false
  handle.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    moved = false
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: host.offsetLeft, top: host.offsetTop }
    handle.setPointerCapture(e.pointerId)
  }
  handle.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!moved && Math.hypot(dx, dy) < 5) return
    moved = true
    point = { x: clamp((drag.left + dx) / innerWidth, 0, 1), y: clamp((drag.top + dy) / innerHeight, 0, 1) }
    place()
  }
  handle.onlostpointercapture = () => {
    drag = undefined
    if (moved)
      try {
        localStorage.setItem(key, JSON.stringify(point))
      } catch {}
  }
  function expand(value: boolean) {
    handle.setAttribute('aria-expanded', String(value))
    menu.hidden = !value
    render()
  }
  handle.onclick = (e) => {
    if (moved && e.detail) return
    if (panel.snapshot().phase !== 'idle') return expand(Boolean(menu.hidden))
    if (panel.snapshot().binding === 'checking') return open?.()
    void panel.start().then(() => {
      if (
        !signal.aborted &&
        panel.snapshot().phase === 'idle' &&
        panel.snapshot().message &&
        panel.snapshot().message !== '通话已结束。'
      )
        open?.()
    })
  }
  task.onclick = () => {
    if (panel.snapshot().phase === 'idle') handle.click()
  }
  host.onkeydown = (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      e.stopPropagation()
      expand(false)
      handle.focus()
    }
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!menu.hidden && !e.composedPath().includes(host)) expand(false)
    },
    { signal, capture: true },
  )
  button('open').hidden = !open
  button('open').onclick = () => {
    expand(false)
    open?.()
  }
  button('end').onclick = () => panel.hangup()
  action.onclick = () => {
    if (panel.snapshot().phase === 'ready' && !panel.snapshot().localReading) panel.wake()
    else panel.interrupt()
  }
  window.addEventListener('resize', place, { signal })
  function render() {
    const state = panel.snapshot()
    const [mode, label] = pose(state)
    const offline = state.phase === 'idle'
    if (offline) {
      menu.hidden = true
      handle.removeAttribute('aria-expanded')
    } else handle.setAttribute('aria-expanded', String(!menu.hidden))
    bot.dataset.xzBot = mode
    const text = locale.text
    const phase =
      (mode === 'asleep' ? text('空闲') + ' · ' : '') +
      text(label) +
      (mode === 'asleep' && state.word ? ' · ' + state.word : '')
    const message = text(state.server?.kind === 'selfHosted' ? '自建服务' : '小智官方') + ' · ' + phase
    const unread = state.unreadReports ?? 0
    const active = [
      state.taskRunning ? text('DSH 任务进行中') : '',
      unread ? text('DSH 未读回执') + ' ' + unread : '',
    ]
      .filter(Boolean)
      .join(' · ')
    handle.title = message + (active ? ' · ' + active : '')
    handle.setAttribute('aria-label', handle.title)
    const badge = offline || state.inputPaused ? 'micOff' : state.typed ? 'keyboard' : 'mic'
    if (handle.dataset.badge !== badge) {
      handle.dataset.badge = badge
      handle.querySelector('span')!.innerHTML = icon(badge, 13)
    }
    task.hidden = !menu.hidden
    task.dataset.phase = mode
    task.querySelector('b')!.textContent = phase
    task.querySelector('small')!.textContent = active.replace(' · DSH ', ' · ')
    task.querySelector('small')!.hidden = !active
    detail.hidden = !active
    detail.textContent = active + (unread ? ' · ' + text('可说“请读取下一条未读任务回执”。') : '')
    status.textContent = message
    button('open').textContent = text('小智客户端')
    button('end').textContent = text('断开')
    action.hidden = mode !== 'asleep' && mode !== 'thinking' && mode !== 'speaking'
    action.textContent = text(mode === 'asleep' ? '点按唤醒' : '打断')
    place()
  }
  document.body.append(host)
  const off = locale.subscribe(render)
  return {
    host,
    render,
    close() {
      life.abort()
      off()
      host.remove()
    },
  }
}

/** Keep one idle entry in the DSH shell. Embedded panels only float during calls. */
export function callRobot(panel: PanelContext, open?: () => void) {
  let robot: ReturnType<typeof mountRobot> | undefined
  let enabled = false
  let background = false
  let floating = callPreferences().floating
  let last = ''
  function sync(state: Readonly<PanelState>) {
    const key = [
      state.phase,
      state.server?.kind,
      state.typed,
      state.armed,
      state.inputPaused,
      state.word,
      state.localReading,
      state.taskRunning,
      state.unreadReports,
      state.awaitingReport,
      background,
      floating,
      enabled,
    ].join()
    if (last === key) return
    last = key
    const idle = state.phase === 'idle'
    const showRobot = enabled && floating
    // A hidden mascot must not strand a live microphone after leaving
    // the panel. Keep only the compact call control until hangup.
    if ((idle && !open) || (!showRobot && (idle || !background))) {
      robot?.close()
      robot = undefined
    } else {
      robot ??= mountRobot(panel, open)
      robot.host.toggleAttribute('data-panel', !background)
      robot.host.toggleAttribute('data-compact', !showRobot)
      robot.render()
    }
  }
  panel.subscribe(sync)
  watchCallPreferences(panel.signal, () => {
    floating = callPreferences().floating
    sync(panel.snapshot())
  })
  panel.signal.addEventListener('abort', () => robot?.close(), { once: true })
  return {
    enable(value: boolean, away: boolean) {
      enabled = value
      background = away
      sync(panel.snapshot())
    },
  }
}
