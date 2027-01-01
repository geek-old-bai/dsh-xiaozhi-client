// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import manifest from '../../package.json' with { type: 'json' }
// Only a versioned DSH sibling chunk, never a remote script.
declare const __AUDIO_CHUNK__: string
declare const __PACKED_AUDIO__: string
window.__ModuleLoader__.load({
  id: manifest.name,
  chunk: __AUDIO_CHUNK__,
  factory: () => ({ data: __PACKED_AUDIO__ }),
})
export {}
