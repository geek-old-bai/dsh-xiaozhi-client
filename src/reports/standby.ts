// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { ServerProfile } from '../../types/ui.d.ts'
import { mayResumeVoice } from '../call-window.ts'
import { callPreferences } from '../call-preferences.ts'
import { current } from '../locale/current.ts'
import { voicePost } from '../voice-client.ts'
import { DEVICE_PATH, DEVICE_TAG } from '../voice-contract.ts'
import { taskReports } from './client.ts'

export const canWait = () =>
  callPreferences().reconnect && taskReports.mode() === 'client' && taskReports.localReadout()

/** Scoped to a previously connected voice session. Do not persist or resume on app launch. */
export async function waitForReport(
  target: ServerProfile,
  signal: AbortSignal,
  disconnected: Promise<void>,
  resume: (key: string) => Promise<void>,
) {
  const key = crypto.randomUUID()
  let armed = false
  try {
    await disconnected
    while (!signal.aborted && canWait() && !document.hidden) {
      armed = true
      const response = await voicePost(
        DEVICE_PATH,
        DEVICE_TAG,
        { op: 'standby', key, target, locale: current() },
        signal,
        18000,
      )
      if (!response.ok || typeof response.pending !== 'boolean') return
      if (!response.pending) continue
      if ((await mayResumeVoice(signal)) && !signal.aborted && canWait()) await resume(key)
      return
    }
  } catch {
    // A cancelled watch or an older host must never cause a speculative dial.
  } finally {
    if (armed)
      void voicePost(DEVICE_PATH, DEVICE_TAG, { op: 'standbyOff', key }, undefined, 4000, true).catch(
        () => {},
      )
  }
}
