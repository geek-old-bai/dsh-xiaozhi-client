// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../service.ts'
import type { PanelOptions, PanelContext, XiaozhiUI } from '../../types/ui.d.ts'
import { callRobot } from './call-robot.ts'
import { controller } from './controller.ts'
import { splitCaption, toolLabels } from './chat/tool-caption.ts'
import { defaultPanel } from './panel.ts'
import { locale } from '../locale/view.ts'
import { createVisibility } from './visibility.ts'

export function createUI(core: XiaozhiService, lifetime: AbortSignal) {
  const visibility = createVisibility(lifetime)
  const layers = new Map<symbol, PanelOptions>()
  const panels = new Set<(options: PanelOptions) => void>()
  const occupied = new WeakSet<HTMLElement>()
  const defaults: PanelOptions = {}
  const current = () => [...layers.values()].at(-1) ?? defaults
  const update = () => {
    for (const draw of panels) draw(current())
  }
  lifetime.addEventListener(
    'abort',
    () => {
      layers.clear()
      panels.clear()
    },
    { once: true },
  )

  // One controller per DSH window. Neither attaching it nor redrawing a view opens the mic.
  function connection(open?: () => void) {
    const owner = new AbortController()
    const signal = AbortSignal.any([owner.signal, lifetime])
    const session = controller(core, signal, !!open)
    const robot = callRobot(session, open)
    window.addEventListener('pagehide', () => session.hangup(), { signal })
    return { owner, session, robot }
  }
  let shared: ReturnType<typeof connection> | undefined
  let views = 0
  function refreshRobot() {
    if (!shared) return
    const enabled = visibility.get().floating && !current().hidden?.includes('floating')
    shared.robot.enable(enabled, !views)
  }
  visibility.subscribe(refreshRobot)
  function attach(open: () => void) {
    const link = (shared ??= connection(open))
    refreshRobot()
    return () => {
      if (shared === link) shared = undefined
      link.owner.abort()
    }
  }
  function mount(host: HTMLElement, options: PanelOptions, open?: () => void) {
    const sidebar = !!open
    lifetime.throwIfAborted()
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
    if (occupied.has(host) || root.childNodes.length) throw Error('请使用空的小智界面容器。')
    occupied.add(host)
    const life = new AbortController()
    const link = sidebar ? (shared ??= connection(open)) : connection()
    const { session, robot } = link
    if (sidebar) views++
    let view: AbortController | undefined
    let previous: PanelOptions | undefined
    let pending: PanelOptions | undefined
    function clear() {
      view?.abort()
      session.cancelBinding()
      view = undefined
      root.replaceChildren()
    }
    function draw(next: PanelOptions) {
      if (life.signal.aborted) return
      pending = undefined
      if (previous === next) return
      // A full replacement may hide active microphone controls. Wait for hangup first.
      if (
        previous &&
        (previous.render !== next.render || previous.slots?.controls !== next.slots?.controls) &&
        session.snapshot().phase !== 'idle'
      ) {
        pending = next
        return
      }
      clear()
      previous = next
      if (sidebar) refreshRobot()
      else robot.enable(!next.hidden?.includes('floating'), false)
      const { signal } = (view = new AbortController())
      const panel: PanelContext = {
        signal,
        snapshot: () => {
          signal.throwIfAborted()
          return session.snapshot()
        },
        subscribe(fn) {
          signal.throwIfAborted()
          const off = session.subscribe(fn)
          signal.addEventListener('abort', off, { once: true })
          return off
        },
        selectServer: (value) => !signal.aborted && session.selectServer(value),
        start: async () => {
          if (!signal.aborted) await session.start()
        },
        send: async (text) => !signal.aborted && session.send(text),
        hangup: () => {
          if (!signal.aborted) session.hangup()
        },
        clearHistory: () => {
          if (!signal.aborted) session.clearHistory()
        },
        wake: () => {
          if (!signal.aborted) session.wake()
        },
        interrupt: () => {
          if (!signal.aborted) session.interrupt()
        },
        configure: (value) => {
          if (!signal.aborted) session.configure(value)
        },
        cancelBinding: () => {
          if (!signal.aborted) session.cancelBinding()
        },
        getCode: async () => {
          if (!signal.aborted) await session.getCode()
        },
        verify: async () => {
          if (!signal.aborted) await session.verify()
        },
      }
      try {
        if (next.render) {
          let embedded = false
          const dispose = next.render(root, panel, (host, options = {}) => {
            signal.throwIfAborted()
            if (embedded || !root.contains(host)) throw Error('请提供当前界面中的独立容器。')
            const child = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
            if (child.childNodes.length) throw Error('小智对话容器必须为空。')
            embedded = true
            // Dispose feature listeners (including activation timers) while their DOM still exists.
            defaultPanel(child, panel, options, core)
            signal.addEventListener('abort', () => child.replaceChildren(), { once: true })
          })
          if (dispose) signal.addEventListener('abort', dispose, { once: true })
        } else defaultPanel(root, panel, next, core)
      } catch (e) {
        clear()
        if (next === defaults) throw e
        console.warn('小智自定义界面加载失败，恢复默认界面。')
        draw(defaults)
      }
    }
    function dispose() {
      if (life.signal.aborted) return
      lifetime.removeEventListener('abort', dispose)
      panels.delete(draw)
      life.abort()
      clear()
      occupied.delete(host)
      if (sidebar) {
        views--
        if (!lifetime.aborted) refreshRobot()
      } else link.owner.abort()
    }
    lifetime.addEventListener('abort', dispose, { once: true })
    if (sidebar) panels.add(draw)
    const unsubscribe = session.subscribe((s) => {
      if (s.phase === 'idle' && pending)
        queueMicrotask(() => {
          if (pending) draw(pending)
        })
    })
    life.signal.addEventListener('abort', unsubscribe, { once: true })
    try {
      draw(options)
    } catch (e) {
      dispose()
      throw e
    }
    return dispose
  }
  const ui: XiaozhiUI = {
    controlVisibility: visibility.control,
    locale,
    toolCaption(raw, streaming) {
      const caption = splitCaption(raw, streaming)
      return { ...caption, label: caption.label ? locale.text(caption.label, toolLabels) : '' }
    },
    panelId: 'geek-old-bai-xiaozhi-client',
    register(options) {
      lifetime.throwIfAborted()
      const key = Symbol()
      layers.set(key, options)
      update()
      refreshRobot()
      return () => {
        const active = layers.has(key) && [...layers.keys()].at(-1) === key
        layers.delete(key)
        if (active) {
          update()
          refreshRobot()
        }
      }
    },
    mount: (host, options = {}) => mount(host, options),
  }
  return {
    ui,
    attach,
    visibility,
    sidebar: (host: HTMLElement, open: () => void) => mount(host, current(), open),
  }
}
