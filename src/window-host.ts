// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { voiceHandler } from './voice-host.ts'
import { macCallState } from './mac-call-state.ts'
import { watchMacConsole } from './mac-call-watch.ts'
import { windowState, WINDOW_TAG, type HostWindow } from './window-contract.ts'

type Watcher = { read(): Promise<HostWindow>; close(): void; readonly continuity?: string }

/** Use only the local DSH desktop's own ancestry. The helper returns a
 * fixed enum, never a process id, a window handle, or a screen image. */
function windows(): Watcher | undefined {
  if (
    (process.platform !== 'win32' && process.platform !== 'darwin') ||
    !process.versions.electron ||
    process.env.ELECTRON_RUN_AS_NODE !== '1'
  )
    return
  const mac = process.platform === 'darwin'
  const bin = mac
    ? '/usr/bin/osascript'
    : join(
        process.env.SystemRoot || 'C:/Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      )
  const file = fileURLToPath(new URL('./windows-call-state.ps1', import.meta.url))
  const child = spawn(
    bin,
    mac
      ? ['-l', 'JavaScript', '-e', '(' + macCallState.toString() + ')()']
      : ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', file, String(process.ppid)],
    { windowsHide: true, stdio: 'pipe' },
  )
  let closed = false
  let resolve: ((value: HostWindow) => void) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const close = () => {
    if (closed) return
    closed = true
    clearTimeout(timer)
    resolve?.('unknown')
    resolve = undefined
    child.kill()
  }
  child.on('error', close).on('exit', close)
  child.stderr.resume()
  child.stdin.on('error', close)
  child.stdout.on('error', close)
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => {
    if (!resolve || !windowState(line)) return close()
    clearTimeout(timer)
    const done = resolve
    resolve = undefined
    done(line)
  })
  const source: Watcher = {
    close,
    read: () =>
      new Promise<HostWindow>((done) => {
        if (closed || resolve) return done('unknown')
        resolve = done
        timer = setTimeout(close, 9800)
        child.stdin.write('state\n')
      }),
  }
  return mac ? watchMacConsole(source) : source
}

/** One pinned window per desktop. A long poll provides a clock even when
 * Chromium throttles the renderer. Stop the helper if the client disappears. */
export function createWindowHandler(lifetime: AbortSignal, open: () => Watcher | undefined = windows) {
  let active: Watcher | undefined
  let pending: Promise<HostWindow> | undefined
  let idle: ReturnType<typeof setTimeout> | undefined
  const close = () => {
    clearTimeout(idle)
    active?.close()
    active = undefined
    pending = undefined
  }
  lifetime.addEventListener('abort', close, { once: true })
  return voiceHandler(
    WINDOW_TAG,
    80,
    async (msg, signal) => {
      if (lifetime.aborted || Object.keys(msg).length !== 1 || (msg.op !== 'state' && msg.op !== 'watch'))
        return
      const monitor = (active ??= open())
      if (!monitor) return { ok: false }
      clearTimeout(idle)
      idle = setTimeout(close, 15000).unref()
      if (msg.op === 'watch') await delay(200, undefined, { signal })
      if (active !== monitor || signal.aborted || lifetime.aborted) return
      // A warm-up may still be running when visibility changes. Never use
      // an answer sampled before this request to unmute a covered window.
      if (pending) await pending
      if (active !== monitor || signal.aborted || lifetime.aborted) return
      const check = (pending ??= monitor.read())
      const state = await check
      if (pending === check) pending = undefined
      if (active !== monitor || lifetime.aborted) return
      if (state === 'unknown') close()
      const continuity = state === 'shown' ? monitor.continuity : undefined
      return { ok: true, state, continuity }
    },
    lifetime,
  )
}
