// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { ServerProfile } from '../types/ui.d.ts'
import { serverProfile } from './voice-contract.ts'

export const serverKey = 'xiaozhi-client.server.v1'
export function selectedServer(): ServerProfile {
  try {
    const value = serverProfile(JSON.parse(localStorage.getItem(serverKey) ?? 'null'))
    if (value) return value
  } catch {}
  return { kind: 'official' }
}
