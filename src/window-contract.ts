// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { OTA_CHANNEL } from './official-contract.ts'
export function isCallDesktop() {
  return (
    typeof location !== 'undefined' &&
    location.protocol === 'dsh-app:' &&
    location.hostname === 'app' &&
    /^(?:Win|Mac)/i.test(navigator.platform)
  )
}
export const WINDOW_PATH = OTA_CHANNEL + '/call-window'
export const WINDOW_TAG = 'xiaozhi-window-v1'
const values = ['shown', 'front', 'hidden', 'minimized', 'locked', 'suspended', 'unknown'] as const
export type HostWindow = (typeof values)[number]
export function windowState(value: unknown): value is HostWindow {
  return values.some((s) => s === value)
}
