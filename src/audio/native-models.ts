// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { macLibraryDirectory } from './mac-sherpa.ts'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, lstatSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SpeechResult } from '../voice-contract.ts'

export type LocalInference =
  | { op: 'prepare-asr' }
  | { op: 'asr'; data: string }
  | { op: 'tts'; text: string; language: 'zh-CN' | 'en-US'; slow: boolean }

export const modelsDir = () =>
  join(
    process.env.DSH_HOME || join(homedir(), '.dsh'),
    'speech-to-text',
    'sensevoice',
    'models',
    'sensevoice-onnx',
  )
// Match the release pinned in DSH's speech-to-text-sensevoice/runtime/assets.json.
// No model directory, executable, or remote URL can be provided by the UI.
export const senseFiles = [
  ['model.int8.onnx', 239233841, 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51'],
  ['tokens.txt', 315894, 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc'],
] as const

function nodeRuntime() {
  if (!process.versions.electron) return process.execPath
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  const base =
    process.env.DSH_DESKTOP_PRIMARY_RUNTIME_DIR ||
    (resources && join(resources, 'runtime', 'primary-runtime'))
  return base && join(base, 'dependencies', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
}

const entry = fileURLToPath(
  new URL(
    import.meta.url.endsWith('.ts') ? './native-inference.ts' : './native-inference.js',
    import.meta.url,
  ),
)

/** Keep native allocations out of Electron. The worker uses DSH's bundled
 * Node and the plugin's own installed Sherpa. Anonymous IPC only. */
export class NativeModels {
  #child?: ChildProcess
  #next = 0
  #pending = new Map<number, (result?: SpeechResult) => void>()
  #idle?: ReturnType<typeof setTimeout>
  #lifetime: AbortSignal
  constructor(lifetime: AbortSignal) {
    this.#lifetime = lifetime
    lifetime.addEventListener('abort', () => this.#close(), { once: true })
  }
  get hasSenseVoice() {
    try {
      const runtime = nodeRuntime()
      return (
        !!runtime &&
        existsSync(runtime) &&
        existsSync(entry) &&
        senseFiles.every(([name, size]) => {
          const file = lstatSync(join(modelsDir(), name))
          return file.isFile() && file.size === size
        })
      )
    } catch {
      return false
    }
  }
  #close(child = this.#child) {
    if (!child || child !== this.#child) return
    this.#child = undefined
    clearTimeout(this.#idle)
    for (const finish of this.#pending.values()) finish()
    if (child.connected) child.disconnect()
    if (child.exitCode === null && !child.killed) child.kill()
  }
  #start() {
    if (this.#child?.connected) return this.#child
    this.#close()
    const node = nodeRuntime()
    if (!node || !existsSync(node) || !existsSync(entry)) return
    const env: NodeJS.ProcessEnv = {}
    for (const key of [
      'SYSTEMROOT',
      'WINDIR',
      'TEMP',
      'TMP',
      'USERPROFILE',
      'HOME',
      'PATH',
      'DSH_HOME',
      'XIAOZHI_KOKORO_ROOT',
      'XIAOZHI_KOKORO_MODEL',
    ]) {
      const value = process.env[key]
      if (value) env[key] = value
    }
    // Scope this to the inference child, never the desktop or global shell.
    if (process.platform === 'darwin') {
      const dir = macLibraryDirectory(process.arch)
      if (dir) env.DYLD_LIBRARY_PATH = dir
    }
    const child = spawn(node, [entry], {
      env,
      windowsHide: true,
      serialization: 'json',
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    this.#child = child
    child.on('error', () => this.#close(child))
    child.once('exit', () => this.#close(child))
    child.on('message', ({ id, result }: { id: number; result?: SpeechResult }) => {
      if (child === this.#child) this.#pending.get(id)?.(result)
    })
    return child
  }
  async infer(input: LocalInference, signal: AbortSignal): Promise<SpeechResult | undefined> {
    if (this.#lifetime.aborted || signal.aborted || this.#pending.size >= 4) return
    let child: ChildProcess | undefined
    try {
      child = this.#start()
    } catch {
      return
    }
    if (!child) return
    clearTimeout(this.#idle)
    const id = ++this.#next
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.#close(child), input.op === 'tts' ? 82000 : 15000)
      const abort = () => finish()
      const finish = (result?: SpeechResult) => {
        if (!this.#pending.delete(id)) return
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        if (!this.#pending.size && this.#child === child)
          this.#idle = setTimeout(() => this.#close(child), 90000).unref()
        resolve(result)
      }
      this.#pending.set(id, finish)
      signal.addEventListener('abort', abort, { once: true })
      try {
        child.send({ id, input }, (err) => {
          if (err) finish()
        })
      } catch {
        finish()
      }
    })
  }
}
