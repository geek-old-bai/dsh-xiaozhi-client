// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

export const idleOptions = [90, 240, 600, 1800, 3600, 0] as const
const key = 'xiaozhi-client.call.v1'
const listeners = new Set<() => void>()

export function callPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    return {
      floating: saved.floating !== false,
      reconnect: saved.reconnect !== false,
      idleSeconds: idleOptions.find((v) => v === saved.idleSeconds) ?? 240,
    }
  } catch {
    return { floating: true, reconnect: true, idleSeconds: 240 }
  }
}

export function saveCallPreferences(change: Partial<ReturnType<typeof callPreferences>>) {
  try {
    localStorage.setItem(key, JSON.stringify({ ...callPreferences(), ...change }))
  } catch {
    return false
  }
  for (const update of listeners) update()
  return true
}

export function watchCallPreferences(signal: AbortSignal, update: () => void) {
  if (signal.aborted) return
  listeners.add(update)
  signal.addEventListener('abort', () => listeners.delete(update), { once: true })
}
