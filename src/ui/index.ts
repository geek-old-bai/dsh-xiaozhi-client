// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../service.ts'
import type { PanelOptions, PanelContext, XiaozhiUI } from '../../types/ui.d.ts'
import { callRobot } from './call-robot.ts'
import { controller } from './controller.ts'
import { defaultPanel } from './panel.ts'
import { locale } from '../locale/view.ts'

export function createUI(core: XiaozhiService, lifetime: AbortSignal) {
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

  // The DSH main slot unmounts when switching to a conversation. Only an
  // established sidebar call with visible controls may outlive that view.
  function connection(open?: () => void) {
    const owner = new AbortController()
    const signal = AbortSignal.any([owner.signal, lifetime])
    const session = controller(core, signal)
    const robot = callRobot(session, open)
    window.addEventListener('pagehide', () => session.hangup(), { signal })
    return { owner, session, robot }
  }
  let parked: ReturnType<typeof connection> | undefined
  let unwatch: (() => void) | undefined
  function mount(host: HTMLElement, options: PanelOptions, open?: () => void) {
    const sidebar = !!open
    lifetime.throwIfAborted()
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
    if (occupied.has(host) || root.childNodes.length) throw Error('请使用空的小智界面容器。')
    occupied.add(host)
    const life = new AbortController()
    const link = (sidebar && parked) || connection(open)
    const { session, robot } = link
    if (sidebar) {
      parked = undefined
      unwatch?.()
      unwatch = undefined
    }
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
      // The default main panel already owns visible in-call controls.
      robot.enable((!sidebar || next !== defaults) && !next.hidden?.includes('floating'))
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
            signal.addEventListener('abort', () => child.replaceChildren(), { once: true })
            defaultPanel(child, panel, options, core)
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
      // Mount the floating controls before retaining a background microphone.
      if (!lifetime.aborted && sidebar && previous === defaults && !parked) robot.enable(true)
      if (!lifetime.aborted && sidebar && robot.visible && !parked) {
        parked = link
        unwatch = session.subscribe((state) => {
          if (state.phase === 'idle' && parked === link) {
            parked = undefined
            unwatch = undefined
            link.owner.abort()
          }
        })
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
    locale,
    panelId: 'geek-old-bai-xiaozhi-client',
    register(options) {
      lifetime.throwIfAborted()
      const key = Symbol()
      layers.set(key, options)
      update()
      return () => {
        const active = layers.has(key) && [...layers.keys()].at(-1) === key
        layers.delete(key)
        if (active) update()
      }
    },
    mount: (host, options = {}) => mount(host, options),
  }
  return { ui, sidebar: (host: HTMLElement, open: () => void) => mount(host, current(), open) }
}
