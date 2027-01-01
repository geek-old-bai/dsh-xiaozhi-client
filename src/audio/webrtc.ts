// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { frameSize } from './vad.ts'
import { AudioSetupError } from './settings.ts'

declare const __FVAD_WASM__: string
export interface FrameModel {
  detect(frame: Int16Array): boolean
  reset(): void
  close(): void
}

// The Emscripten ABI is pinned to @echogarden/fvad-wasm 0.2.0. Use the WASM
// directly, without its URL loader, eval, remote scripts or mutable global state.
// Port names reflect this specific build. Upgrades must pass the audio fixture tests.
type Abi = {
  c: WebAssembly.Memory
  d(): void
  e(): number
  f(bytes: number): number
  g(vad: number): void
  h(vad: number): void
  i(buf: number): void
  j(vad: number, mode: number): number
  k(vad: number, rate: number): number
  l(vad: number, buf: number, samples: number): number
}
let cached: Promise<WebAssembly.Module> | undefined
function embedded() {
  if (!cached) {
    const bytes = Uint8Array.from(atob(__FVAD_WASM__), (char) => char.charCodeAt(0))
    cached = WebAssembly.compile(bytes).catch((error) => {
      cached = undefined
      throw error
    })
  }
  return cached
}
export async function createWebRtcVad(mode: number, module?: WebAssembly.Module): Promise<FrameModel> {
  try {
    if (!Number.isInteger(mode) || mode < 0 || mode > 3) throw Error()
    const instance = new WebAssembly.Instance(module ?? (await embedded()), {
      a: {
        a: () => {
          throw Error()
        },
        b: () => 0,
      },
    })
    const lib = instance.exports as unknown as Abi
    lib.d()
    const vad = lib.e(),
      buf = lib.f(frameSize * 2)
    if (!vad || !buf) throw Error()
    const samples = new Int16Array(lib.c.buffer, buf, frameSize)
    let open = true
    function setup() {
      if (lib.k(vad, 16000) !== 0 || lib.j(vad, mode) !== 0) throw Error()
    }
    setup()
    return {
      detect(frame) {
        if (!open || frame.length !== frameSize) throw Error('VAD 需要连续的 20 毫秒音频')
        samples.set(frame)
        try {
          const active = lib.l(vad, buf, frameSize)
          if (active !== 0 && active !== 1) throw Error('WebRTC VAD 返回错误')
          return active === 1
        } finally {
          samples.fill(0)
        }
      },
      reset() {
        if (!open) return
        lib.g(vad)
        setup()
      },
      close() {
        if (!open) return
        open = false
        samples.fill(0)
        lib.h(vad)
        lib.i(buf)
      },
    }
  } catch {
    throw new AudioSetupError('无法加载本机 WebRTC VAD。请检查插件版本，或选择自适应能量检测。')
  }
}
