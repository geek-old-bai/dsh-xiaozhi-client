// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { Analysis } from './protocol.ts'
import type { AudioSettings } from './settings.ts'

export type Playback = { context: AudioContext; bus: GainNode }

/** Render and echo reference both come from the output of this one gain.
 * Never touch system volume. A quick VAD hint only ducks, never sends audio. */
export function playbackBus(context: AudioContext, settings: Pick<AudioSettings, 'duck' | 'voiceprint'>) {
  // Early VAD has no speaker identity. With owner filtering the verified
  // start callback handles interruption, so leave this gain alone.
  const duck = settings.duck && settings.voiceprint !== 'owner'
  const bus = context.createGain()
  bus.connect(context.destination)
  let reduced = false
  let release: ReturnType<typeof setTimeout> | undefined
  let audibleUntil = 0
  function set(active: boolean) {
    if (reduced === active || context.state === 'closed') return
    reduced = active
    const now = context.currentTime
    const gain = bus.gain
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(now)
    else {
      const value = gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(value, now)
    }
    gain.linearRampToValueAtTime(active ? 0.1 : 1, now + (active ? 0.04 : 0.16))
  }
  function restore() {
    audibleUntil = 0
    clearTimeout(release)
    set(false)
  }
  return {
    context,
    bus,
    restore,
    update(info: Analysis) {
      if (!duck) return
      if (info.render) audibleUntil = context.currentTime + 0.24
      if ((info.early || info.voice) && context.currentTime < audibleUntil) {
        set(true)
        clearTimeout(release)
        release = setTimeout(restore, 520)
      }
    },
    close() {
      clearTimeout(release)
      bus.disconnect()
    },
  }
}
