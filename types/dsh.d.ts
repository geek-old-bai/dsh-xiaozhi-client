// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

interface Window {
  __ModuleLoader__: {
    load(entry: {
      id: string
      factory(require: {
        (name: 'react'): Parameters<typeof import('../src/ui/sidebar.ts').registerSidebar>[1]
        async?(chunk: string): Promise<unknown>
      }): {
        inject: string[]
        apply(ctx: {
          get?(service: 'pluginNavigation'): { openList(): void } | undefined
          effect(init: () => () => void, description?: string): void
          provide(
            name: 'xiaozhiClient',
            value: import('../src/service.ts').XiaozhiService & { ui: import('./ui.d.ts').XiaozhiUI },
          ): void
          inject?(
            keys: ['locale'],
            setup: (scope: {
              locale: import('../src/locale/current.ts').LocaleSource
              effect(init: () => () => void, description: string): void
            }) => unknown,
          ): unknown
          inject?(
            keys: ['workspaces'],
            setup: (scope: {
              workspaces: import('../src/reports/client.ts').Workspaces
              effect(init: () => () => void, description: string): void
            }) => unknown,
          ): unknown
          inject?(
            keys: ['sessions'],
            setup: (scope: {
              sessions: import('../src/reports/client.ts').Sessions
              effect(init: () => () => void, description: string): void
            }) => unknown,
          ): unknown
          inject?(
            keys: ['slots', 'layout'],
            setup: (scope: import('../src/ui/sidebar.ts').SidebarHost) => void,
          ): unknown
        }): void
      }
    }): void
    load(entry: { id: string; chunk: string; factory(): { data: string } }): void
  }
}
