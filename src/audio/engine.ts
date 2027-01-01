// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { unpack, type Analysis, type Reply, type Request, type Weights } from './protocol.ts'
import { AudioSetupError, type AudioSettings } from './settings.ts'
declare const __AUDIO_DIGEST__: string

export type LoadAudio = () => Promise<unknown>
export interface Inference {
  write(pcm: Int16Array<ArrayBuffer>, ref: Float32Array<ArrayBuffer>, armed: boolean): void
  reset(): void
  /** Start a draft for the current utterance using the buffered onset. */
  draftStart(): void
  /** Stop the draft when the utterance ends or is discarded. */
  draftReset(): void
  /** Speaker embedding of one complete utterance; resolves with a Float32Array. */
  embed(pcm: Int16Array): Promise<Float32Array>
}

export async function openBundle(data: unknown, digest: string) {
  if (typeof data !== 'string' || data.length > 40_000_000) throw Error()
  const raw = atob(data)
  const packed = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) packed[i] = raw.charCodeAt(i)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', packed))
  if (Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('') !== digest)
    throw Error('语音包校验失败')
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  const bytes = await new Response(stream).arrayBuffer()
  const [source] = unpack(bytes)
  return { source, bytes }
}

export async function runtime(load: LoadAudio | undefined) {
  if (!load) throw Error('缺少本机语音模块')
  const pack = (await load()) as { data?: unknown }
  return openBundle(pack?.data, __AUDIO_DIGEST__)
}

export function requiresEngine(s: AudioSettings) {
  return (
    s.vad === 'silero' ||
    s.wake === 'sherpa' ||
    s.echo === 'aec3' ||
    s.voiceprint === 'owner' ||
    s.streaming === true
  )
}

/** All async boundaries are scoped to a single invocation. Invalidation is
 * synchronous on the UI thread, even if a decode is still running. */
export function openEngine(
  signal: AbortSignal,
  config: AudioSettings,
  load: LoadAudio | undefined,
  weights: Weights,
  deliver: (pcm: Int16Array, info: Analysis) => void,
  lost: (message: string) => void,
  localPlayback = false,
) {
  signal.throwIfAborted()
  return new Promise<Inference>((resolve, reject) => {
    let worker: Worker | undefined
    let url = ''
    let ready = false
    let closed = false
    let epoch = 0
    let sent = 0
    let received = 0
    let watchdog: ReturnType<typeof setTimeout> | undefined
    const pending = new Map<
      number,
      {
        resolve: (value: Float32Array) => void
        reject: (error: unknown) => void
        timer: ReturnType<typeof setTimeout>
      }
    >()
    let nextEmbed = 1
    const rejectPending = (error: unknown) => {
      for (const item of pending.values()) {
        clearTimeout(item.timer)
        item.reject(error)
      }
      pending.clear()
    }
    const revoke = () => {
      if (url) URL.revokeObjectURL(url)
      url = ''
    }
    const dispose = () => {
      if (closed) return
      closed = true
      clearTimeout(watchdog)
      rejectPending(new Error('语音引擎已关闭'))
      revoke()
      worker?.terminate()
      worker = undefined
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      dispose()
      reject(signal.reason)
    }
    const fail = (message: string) => {
      if (closed) return
      dispose()
      if (!ready) reject(new AudioSetupError(message))
      else lost(message)
    }
    const damaged = '离线语音包加载或校验失败，未开启麦克风。请更新完整的小智基础插件后重试。'
    const stopped = '本机语音处理异常，已停止收音。请重新开麦。'
    const slow = '本机语音处理超时，已停止收音。请减少后台负载后再开麦。'
    const post = (value: Request, transfer: Transferable[] = []) => {
      if (closed || !worker) return
      try {
        worker.postMessage(value, transfer)
      } catch {
        fail(ready ? stopped : damaged)
      }
    }
    const api: Inference = {
      reset() {
        epoch++
        post({ op: 'reset' })
      },
      draftStart() {
        post({ op: 'draft-start' })
      },
      draftReset() {
        post({ op: 'draft-reset' })
      },
      embed(pcm) {
        if (closed || !worker) return Promise.reject(new Error('语音引擎不可用'))
        const target = worker
        const id = nextEmbed++
        return new Promise<Float32Array>((resolve, reject) => {
          const timer = setTimeout(() => {
            const item = pending.get(id)
            if (!item) return
            pending.delete(id)
            item.reject(new Error('声纹提取超时'))
          }, 20000)
          pending.set(id, { resolve, reject, timer })
          try {
            // Transfer a copy: the caller still needs the clip for ASR/DSH
            // after the voiceprint verdict.
            const copy = pcm.slice()
            target.postMessage({ op: 'embed', id, pcm: copy } as Request, [copy.buffer as ArrayBuffer])
          } catch {
            clearTimeout(timer)
            pending.delete(id)
            reject(new Error('声纹请求失败'))
          }
        })
      },
      write(pcm, ref, armed) {
        if (closed || sent - received >= 40) {
          pcm.fill(0)
          fail(slow)
          return
        }
        if (sent === received) watchdog = setTimeout(() => fail(slow), 1600)
        post({ op: 'frame', seq: ++sent, epoch, pcm, ref, armed }, [pcm.buffer, ref.buffer])
      },
    }
    signal.addEventListener('abort', abort, { once: true })
    watchdog = setTimeout(() => fail('离线语音模型加载超时，未开启麦克风。请重试。'), 20000)
    const start = async () => {
      const { source, bytes } = await runtime(load)
      if (closed) return
      url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
      worker = new Worker(url, { name: 'xiaozhi-offline-audio' })
      worker.onerror = worker.onmessageerror = () => fail(ready ? stopped : damaged)
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (closed) return
        try {
          if (data.op === 'ready' && !ready) {
            ready = true
            revoke()
            clearTimeout(watchdog)
            resolve(api)
            return
          }
          if (data.op === 'error' && data.reason === 'word') {
            fail('离线词表不支持此唤醒词，请改用常用汉字或录入本机短语模板。')
            return
          }
          if (data.op === 'embedding') {
            const item = pending.get(data.id)
            if (item) {
              clearTimeout(item.timer)
              pending.delete(data.id)
              item.resolve(data.embedding)
            }
            return
          }
          if (data.op === 'error' && data.reason === 'embed') {
            const item = pending.get(data.id)
            if (item) {
              clearTimeout(item.timer)
              pending.delete(data.id)
              item.reject(new Error('声纹提取失败'))
            }
            return
          }
          if (
            !ready ||
            data.op !== 'result' ||
            data.seq !== ++received ||
            received > sent ||
            data.pcm.length !== 320
          )
            throw Error()
          clearTimeout(watchdog)
          if (received < sent) watchdog = setTimeout(() => fail(slow), 1600)
          if (data.epoch !== epoch) data.pcm.fill(0)
          else deliver(data.pcm, data.analysis)
        } catch {
          fail(ready ? stopped : damaged)
        }
      }
      post({ op: 'open', bytes, config, weights, localPlayback }, [
        bytes,
        ...Object.values(weights).map((v) => v.buffer),
      ])
    }
    void start().catch(() => fail(damaged))
  })
}
