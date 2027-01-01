// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../service.ts'
import { mountSettings } from './report-settings.ts'
import { locale } from '../locale/view.ts'
type Dispose = () => void
type ReactHost = {
  createElement(tag: string, props: Record<string, unknown>, ...children: unknown[]): unknown
  useRef(initial: null): { current: HTMLElement | null }
  useEffect(setup: () => Dispose | void, dependencies: unknown[]): void
}
export type SidebarHost = {
  slots: {
    inject(slot: string, register: () => Dispose): unknown
    register(slot: Record<string, unknown>, component: (props: { close?: () => void }) => unknown): Dispose
  }
  layout: { selectPanel(id: string): void }
}

export function registerSidebar(
  ctx: SidebarHost,
  react: ReactHost,
  id: string,
  core: XiaozhiService,
  mount: (host: HTMLElement, open: () => void) => Dispose,
) {
  const { createElement: h, useRef, useEffect } = react
  function Panel() {
    const host = useRef(null)
    useEffect(() => (host.current ? mount(host.current, () => ctx.layout.selectPanel(id)) : undefined), [])
    return h('div', {
      ref: host,
      'data-xiaozhi-client': 'sidebar',
      style: {
        width: '100%',
        height: '100%',
        minWidth: 0,
        minHeight: 0,
        flex: '1 1 auto',
        display: 'block',
      },
    })
  }
  function Icon() {
    return h(
      'svg',
      {
        width: 19,
        height: 19,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.9,
        strokeLinecap: 'round',
        'aria-hidden': true,
      },
      h('path', {
        d: 'M3 17v-5a9 9 0 0 1 18 0v5M3 13h3a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2zM21 13h-3a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h1a2 2 0 0 0 2-2z',
      }),
    )
  }
  function Settings({ close }: { close?: () => void }) {
    const host = useRef(null)
    useEffect(
      () =>
        host.current
          ? mountSettings(host.current, core, () => {
              close?.()
              ctx.layout.selectPanel(id)
            })
          : undefined,
      [close],
    )
    return h('div', { ref: host, 'data-xiaozhi-client': 'settings' })
  }
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      {
        name: 'settings.section',
        id,
        order: 60,
        label: () => locale.text('小智客户端'),
      },
      Settings,
    ),
  )
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: id }, Panel))
  const name = 'sidebar.panellist'
  ctx.slots.inject(name, () => {
    const register = () =>
      ctx.slots.register(
        {
          name,
          id,
          order: -51,
          label: locale.text('小智客户端'),
          inject: () => ({ openPanel: () => ctx.layout.selectPanel(id) }),
        },
        Icon,
      )
    let dispose = register()
    const off = locale.subscribe(() => {
      dispose()
      dispose = register()
    })
    return () => {
      off()
      dispose()
    }
  })
}
