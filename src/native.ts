// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { DeviceEvent, Status } from './device/session.ts'

export type NativeCall =
  | { op: 'info' }
  | { op: 'open-console' }
  | { op: 'connect' | 'disconnect' | 'listen' | 'finish' | 'abort' }
  | { op: 'opus'; data: string }
export type NativeResult = {
  ok: boolean
  message?: string
  status?: Status
  configured?: boolean
  activationRequired?: boolean
}
export type BrowserEvent = Exclude<DeviceEvent, { type: 'audio' }> | { type: 'audio'; data: string }
export type NativeBridge = (call: NativeCall) => Promise<NativeResult>

declare global {
  interface Window {
    xiaozhiNative?: NativeBridge
  }
  interface WindowEventMap {
    'xiaozhi:device': CustomEvent<BrowserEvent>
  }
}
export async function invoke(call: NativeCall): Promise<NativeResult> {
  if (!window.xiaozhiNative) return { ok: false, message: '尚未指定本机设备' }
  try {
    return await window.xiaozhiNative(call)
  } catch {
    return { ok: false, message: '本机助手已断开' }
  }
}

export function toBase64(bytes: Uint8Array) {
  let str = ''
  for (let i = 0; i < bytes.length; i += 8192) str += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(str)
}
export function fromBase64(data: string) {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
}
