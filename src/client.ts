// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import manifest from '../package.json' with { type: 'json' }
import { createXiaozhiService } from './service.ts'

declare const __AUDIO_CHUNK__: string

// No React, slots, automatic connection, microphone request or device on load.
window.__ModuleLoader__.load({
  id: manifest.name,
  factory(require) {
    return {
      inject: [],
      apply(ctx) {
        const lifetime = new AbortController()
        ctx.effect(() => () => lifetime.abort(), 'Xiaozhi: release voice front-end')
        ctx.provide(
          'xiaozhiClient',
          createXiaozhiService(lifetime.signal, async () => require?.async?.('./' + __AUDIO_CHUNK__)),
        )
      },
    }
  },
})
