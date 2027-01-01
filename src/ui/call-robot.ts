// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { PanelContext, PanelState } from '../../types/ui.d.ts'
import { locale } from '../locale/view.ts'
import { icon } from './icons.ts'
import styles from './call-robot.css'

// Same client artwork as the Skydive card, rendered without a React dependency.
const face = `<svg data-xz-bot="ready" viewBox="0 0 56 48" width="48" height="42" fill="none" aria-hidden="true">
  <ellipse class="xz-shadow" cx="28" cy="45" rx="14" ry="1.7" fill="#507ee0" opacity=".2"/>
  <g class="xz-body" stroke-linecap="round">
    <path d="M28 12V6" stroke="#4266d9" stroke-width="2.8"/>
    <circle class="xz-lamp" cx="28" cy="5" r="4" fill="#4176ff"/><circle cx="27" cy="4" r="1.2" fill="white"/>
    <rect x="3" y="19" width="50" height="15" rx="5.5" fill="#234fbb"/>
    <rect x="2.6" y="19.8" width="51" height="12.4" rx="4" fill="#6099ff"/>
    <path class="xz-ear" d="M5.6 23v5 M50.4 23v5" stroke="var(--lit)" stroke-width="2.8"/>
    <rect x="7" y="8.5" width="42" height="34" rx="14" fill="#2d57c9"/>
    <rect x="8.6" y="9.9" width="38.8" height="30.5" rx="12.4" fill="#c4daff"/>
    <rect x="9.1" y="10" width="37.8" height="27.8" rx="12" fill="#f5f9ff"/>
    <rect x="11" y="13.5" width="34" height="23" rx="9.6" fill="#89b4ff"/>
    <rect x="11.5" y="14.5" width="33" height="21.3" rx="9.2" fill="#112653"/>
    <path d="M15 20.5q1.5-4 7-4h10" stroke="#2c4480" stroke-width="1.5"/>
    <g class="expression" stroke="var(--lit)">
      <path class="nap" d="M17 25q3 3 6 0m10 0q3 3 6 0M27 30h2" stroke-width="2.2"/>
      <g class="awake">
        <path class="xz-eyes" d="M20 22v4 M36 22v4" stroke-width="4.8"/>
        <path class="smile" d="M24.7 29.4q3.3 4 6.6 0" stroke-width="2"/>
      </g>
      <path d="M16 29h2 M38 29h2" stroke="#ff9eae" stroke-width="2"/>
      <g class="xz-voice" stroke="none" fill="var(--lit)">${[3, 6, 9, 6, 3].map((h, i) => `<rect x="${21 + i * 3}" y="${30 - h / 2}" width="2.1" height="${h}" rx="1"/>`).join('')}</g>
    </g>
    <g class="xz-dots" fill="var(--lit)"><circle cx="20" cy="25" r="2.6"/><circle cx="28" cy="25" r="2.6"/><circle cx="36" cy="25" r="2.6"/></g>
    <path class="xz-wave" d="M-.4 21q-3 5.5 0 11m56.8-11q3 5.5 0 11" stroke="#0eab88" stroke-width="2.2"/>
  </g>
</svg>`

function pose(s: Readonly<PanelState>) {
  if (s.localReading) return ['speaking', '本机正在朗读 DSH 回执']
  if (s.phase === 'connecting') return ['joining', '正在连接']
  if (s.phase === 'waiting') return ['thinking', '等待回复']
  if (s.phase === 'speaking') return ['speaking', '小智正在说话']
  if (s.phase === 'hearing') return ['hearing', '正在听你说']
  if (s.typed) return ['ready', '文字会话']
  return s.armed ? ['asleep', '待唤醒'] : ['ready', '正在听']
}

const key = 'dsh-xiaozhi-client.robot-position.v1'
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

function mountRobot(panel: PanelContext, open?: () => void) {
  const host = document.createElement('div')
  host.dataset.xiaozhiCall = 'floating'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${styles}</style>
    <button id="face" aria-expanded="false" aria-controls="controls">${face}<span></span></button>
    <div id="task" hidden></div>
    <section id="controls" hidden><strong role="status"></strong><small hidden></small>
      <div><button id="open"></button><button id="action"></button><button id="end"></button></div>
    </section>`
  const button = (id: string) => root.querySelector<HTMLButtonElement>('#' + id)!
  const handle = button('face'),
    action = button('action'),
    menu = root.querySelector('section')!
  const task = root.querySelector<HTMLElement>('#task')!
  const status = root.querySelector('strong')!,
    detail = root.querySelector('small')!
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
      point ? point.y * innerHeight : innerHeight - (innerWidth < 560 || panel.snapshot().typed ? 315 : 220),
      38,
      innerHeight - 68,
    )
    host.style.left = Math.round(x) + 'px'
    host.style.top = Math.round(y) + 'px'
    host.toggleAttribute('data-left', x < innerWidth / 2)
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
    if (!moved || !e.detail) expand(Boolean(menu.hidden))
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
    bot.dataset.xzBot = mode
    const text = locale.text
    const message = text(state.server?.kind === 'selfHosted' ? '自建服务' : '小智官方') + ' · ' + text(label)
    const unread = state.unreadReports ?? 0
    const active = [
      state.taskRunning ? text('DSH 任务进行中') : '',
      unread ? text('DSH 未读回执') + ' ' + unread : '',
    ]
      .filter(Boolean)
      .join(' · ')
    handle.title = message + (active ? ' · ' + active : '')
    handle.setAttribute('aria-label', handle.title)
    if (handle.dataset.text !== String(state.typed)) {
      handle.dataset.text = String(state.typed)
      handle.querySelector('span')!.innerHTML = icon(state.typed ? 'keyboard' : 'mic', 13)
    }
    task.hidden = !active || !menu.hidden
    detail.hidden = !active
    task.textContent = unread ? text('DSH 未读回执') + ' ' + unread : active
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

/** The floating controls belong to the connected call, never to a DSH task or its transcript. */
export function callRobot(panel: PanelContext, open?: () => void) {
  let robot: ReturnType<typeof mountRobot> | undefined
  let enabled = true
  let last = ''
  function sync(state: Readonly<PanelState>) {
    const key = [
      state.phase,
      state.server?.kind,
      state.typed,
      state.armed,
      state.localReading,
      state.taskRunning,
      state.unreadReports,
      enabled,
    ].join()
    if (last === key) return
    last = key
    if (!enabled || state.phase === 'idle') {
      robot?.close()
      robot = undefined
    } else if (robot || ['ready', 'hearing', 'waiting', 'speaking'].includes(state.phase)) {
      robot ??= mountRobot(panel, open)
      robot.render()
    }
  }
  panel.subscribe(sync)
  panel.signal.addEventListener('abort', () => robot?.close(), { once: true })
  return {
    get visible() {
      return !!robot?.host.isConnected
    },
    enable(value: boolean) {
      enabled = value
      sync(panel.snapshot())
    },
  }
}
