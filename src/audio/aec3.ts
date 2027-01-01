// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

// A single persistent, mono WebRTC AudioProcessing instance per microphone.
// Advance by 10 ms of audio, not wall-clock jitter between worker messages.
type APM = {
  memory: WebAssembly.Memory
  _initialize(): void
  wap_create(rate: number, ns: number, vad: number): number
  wap_frame(n: number): number
  wap_mic(n: number): number
  wap_ref(n: number): number
  wap_out(n: number): number
  wap_process(n: number): number
  wap_destroy(n: number): void
}

export function createEcho(data: Uint8Array<ArrayBuffer>) {
  let tick = 0n
  const apm = new WebAssembly.Instance(new WebAssembly.Module(data), {
    env: { emscripten_notify_memory_growth: () => {} },
    wasi_snapshot_preview1: {
      clock_time_get: (_id: number, _resolution: bigint, ptr: number) => {
        new DataView(apm.memory.buffer).setBigUint64(ptr, tick, true)
        return 0
      },
      fd_write: () => 8,
      fd_seek: () => 8,
      fd_close: () => 8,
    },
  }).exports as unknown as APM
  apm._initialize()
  // Browser noise suppression is separately configurable. Disable APM NS and AGC.
  const id = apm.wap_create(16000, 0, -1)
  if (!id || apm.wap_frame(id) !== 160) throw Error('AEC3 initialization')
  const block = (p: number) => new Float32Array(apm.memory.buffer, p, 160)
  return (mic: Float32Array, ref: Float32Array) => {
    for (let i = 0; i < 320; i += 160) {
      tick += 10000000n
      block(apm.wap_mic(id)).set(mic.subarray(i, i + 160))
      block(apm.wap_ref(id)).set(ref.subarray(i, i + 160))
      if (apm.wap_process(id) !== 0) throw Error('AEC3 process')
      mic.set(block(apm.wap_out(id)), i)
    }
    if (!mic.every(Number.isFinite)) throw Error('Invalid AEC3 output')
  }
}
