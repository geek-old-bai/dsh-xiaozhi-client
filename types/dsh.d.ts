// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

interface Window {
  __ModuleLoader__: {
    load(entry: {
      id: string
      factory(require: { async?(chunk: string): Promise<unknown> }): {
        inject: string[]
        apply(ctx: {
          effect(init: () => () => void, description?: string): void
          provide(name: 'xiaozhiClient', value: import('../src/service.ts').XiaozhiService): void
        }): void
      }
    }): void
    load(entry: { id: string; chunk: string; factory(): { data: string } }): void
  }
}
