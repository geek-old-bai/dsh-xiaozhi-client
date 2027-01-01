// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { followLocale } from './locale/current.ts'
import manifest from '../package.json' with { type: 'json' }
import { createXiaozhiService } from './service.ts'
import { createUI } from './ui/index.ts'
import { trackFocus, trackWorkspaces } from './reports/client.ts'
import { registerSidebar } from './ui/sidebar.ts'

declare const __AUDIO_CHUNK__: string

// Keep the service usable in headless scopes. Mounting a panel never starts a call.
window.__ModuleLoader__.load({
  id: manifest.name,
  factory(require) {
    return {
      inject: [],
      apply(ctx) {
        const lifetime = new AbortController()
        ctx.effect(() => () => lifetime.abort(), 'Xiaozhi: release voice front-end')
        let layout: import('./ui/sidebar.ts').SidebarHost['layout'] | undefined
        const core = createXiaozhiService(
          lifetime.signal,
          async () => require?.async?.('./' + __AUDIO_CHUNK__),
          () => {
            const navigation = ctx.get?.('pluginNavigation')
            if (navigation?.openList) navigation.openList()
            else if (layout?.selectPanel) layout.selectPanel('plugins')
            else throw Error('Unavailable')
          },
        )
        const { ui, sidebar, visibility, attach } = createUI(core, lifetime.signal)
        ctx.provide('xiaozhiClient', { ...core, ui })
        ctx.inject?.(['locale'], (scope) => {
          if (scope.locale) scope.effect(() => followLocale(scope.locale), 'Xiaozhi: follow DSH language')
        })
        ctx.inject?.(['sessions'], (scope) =>
          scope.effect(() => trackFocus(scope.sessions), 'Xiaozhi: selected session'),
        )
        ctx.inject?.(['workspaces'], (scope) => {
          if (scope.workspaces?.list)
            scope.effect(() => trackWorkspaces(scope.workspaces), 'Xiaozhi: workspace membership')
        })
        ctx.inject?.(['slots', 'layout'], (scope) => {
          layout = scope.layout
          if (typeof document !== 'undefined' && document.body)
            scope.effect(
              () => attach(() => scope.layout.selectPanel(ui.panelId)),
              'Xiaozhi: floating controls',
            )
          registerSidebar(scope, require('react'), ui.panelId, core, sidebar, visibility)
        })
      },
    }
  },
})
