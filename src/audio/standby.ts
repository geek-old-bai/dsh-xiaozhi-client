// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { Playback } from './playback.ts'
import type { AudioSettings } from './settings.ts'
import type { speech } from '../voice-client.ts'

// A standby cue is local UI feedback. It cannot start a cloud turn or
// take ownership of the microphone. Discard late synthesis and stale audio.
export async function announceStandby(
  render: typeof speech,
  output: Playback,
  signal: AbortSignal,
  valid: () => boolean,
  voice: AudioSettings['localVoice'],
  locale: string,
) {
  const ready = () => !signal.aborted && output.context.state === 'running' && valid()
  if ((locale !== 'zh' && locale !== 'en') || !ready()) return
  try {
    const result = await render(
      {
        op: 'speak',
        text: locale === 'zh' ? '我先休息啦，需要时再叫我。' : 'Going on standby. Call me when you need me.',
        language: locale === 'zh' ? 'zh-CN' : 'en-US',
        ...(voice === 'kokoro' ? { engine: 'kokoro' } : {}),
      },
      signal,
    )
    if (!ready() || !result.ok || !result.data) return
    const bytes = Uint8Array.from(atob(result.data), (c) => c.charCodeAt(0))
    const buffer = await output.context.decodeAudioData(bytes.buffer)
    if (!ready()) return
    const source = output.context.createBufferSource()
    const stop = () => {
      signal.removeEventListener('abort', stop)
      source.onended = null
      try {
        source.stop()
      } catch {}
      source.disconnect()
    }
    source.buffer = buffer
    source.connect(output.bus)
    source.onended = stop
    signal.addEventListener('abort', stop, { once: true })
    try {
      source.start()
    } catch {
      stop()
    }
  } catch {
    // Stay armed even if the selected offline voice is unavailable.
  }
}
