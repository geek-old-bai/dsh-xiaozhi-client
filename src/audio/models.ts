// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { AudioSetupError, type AudioSettings } from './settings.ts'
import { requestOfficial, requestSpeaker, requestStream, unpackOfficial } from './archive.ts'
import { zipArchive } from './zipformer.ts'
import { streamArchive } from './stream-asr.ts'
import type { LoadAudio } from './engine.ts'
import {
  catalog,
  officialZip,
  variants,
  modelSize,
  selectedModels,
  type Model,
  type ModelId,
  type Part,
  type Progress,
  type Source,
} from './catalog.ts'
import { indexedModels, type ModelStore } from './model-store.ts'
import type { Weights } from './protocol.ts'

export async function validWeight(part: Pick<Part, 'size' | 'hash'>, bytes: unknown): Promise<boolean> {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== part.size) return false
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (v) => v.toString(16).padStart(2, '0')).join('') === part.hash
}
type Report = (value: Progress) => void
type Fetcher = (url: string, options: RequestInit) => Promise<Response>

const damaged = () => new AudioSetupError('模型文件校验失败，已丢弃。请在「语音设置」中重新下载。')
const unavailable = () => new AudioSetupError('官方源和镜像均下载失败。请检查网络，在「语音设置」中重试。')

/** Stream into a fixed buffer. Even a mirror must match our local digest. */
async function checkedDownload(
  part: Pick<Part, 'size' | 'hash'>,
  signal: AbortSignal,
  request: (scope: AbortSignal) => Promise<Response>,
  report: (n: number) => void,
  timeoutMs = 43000,
) {
  const stop = new AbortController()
  const scope = AbortSignal.any([signal, stop.signal, AbortSignal.timeout(timeoutMs)])
  let idle: ReturnType<typeof setTimeout> | undefined
  function progress() {
    clearTimeout(idle)
    idle = setTimeout(() => stop.abort(), 12000)
  }
  try {
    scope.throwIfAborted()
    report(0)
    progress()
    const response = await request(scope)
    scope.throwIfAborted()
    if (response.status !== 200 || !response.body) throw unavailable()
    const length = response.headers.get('content-length')
    if (length && !response.headers.has('content-encoding') && Number(length) !== part.size) throw damaged()
    const reader = response.body.getReader()
    const bytes = new Uint8Array(part.size)
    let offset = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        scope.throwIfAborted()
        if (done) break
        if (value.length > part.size - offset) throw damaged()
        if (value.length) progress()
        bytes.set(value, offset)
        offset += value.length
        report(offset)
      }
    } finally {
      reader.releaseLock()
    }
    if (offset !== part.size || !(await validWeight(part, bytes.buffer))) throw damaged()
    scope.throwIfAborted()
    return bytes.buffer
  } catch (e) {
    signal.throwIfAborted()
    throw e instanceof AudioSetupError ? e : unavailable()
  } finally {
    clearTimeout(idle)
    stop.abort()
  }
}

export function createModelManager(
  lifetime: AbortSignal,
  load?: LoadAudio,
  options: {
    store?: ModelStore
    fetchFile?: Fetcher
    archive?: typeof requestOfficial
    speaker?: typeof requestSpeaker
    stream?: typeof requestStream
    extract?: typeof unpackOfficial
  } = {},
) {
  const store = options.store ?? indexedModels()
  const fetchFile: Fetcher = options.fetchFile ?? ((url, opts) => fetch(url, opts))
  const requestZip = options.archive ?? requestOfficial
  const requestVoice = options.speaker ?? requestSpeaker
  const requestStreamAsr = options.stream ?? requestStream
  const extract = options.extract ?? unpackOfficial
  // No shared mutable or detached byte arrays. Other callers wait for the
  // cache writer, then read and verify their own snapshot. Cancellation only
  // affects that caller. Both model groups can be downloaded independently.
  const queues = new Map<ModelId, Promise<unknown>>()
  function locked<T>(id: ModelId, signal: AbortSignal, action: () => Promise<T>): Promise<T> {
    if (!Object.hasOwn(catalog, id)) throw new AudioSetupError('未知的离线语音模型。')
    const prior = queues.get(id)
    const next = async () => {
      signal.throwIfAborted()
      if (typeof navigator !== 'undefined' && navigator.locks) {
        return navigator.locks.request('dsh-xiaozhi-client.' + id, { signal }, action)
      }
      return action()
    }
    const task = (prior ?? Promise.resolve()).then(next, next)
    queues.set(id, task)
    const release = () => {
      if (queues.get(id) === task) queues.delete(id)
    }
    void task.then(release, release)
    return task
  }
  async function cached(model: Model, signal: AbortSignal) {
    const files: Weights = {}
    for (const part of model.parts) {
      signal.throwIfAborted()
      const bytes = await store.get(part.hash)
      if (bytes && (await validWeight(part, bytes))) files[part.key] = new Uint8Array(bytes)
    }
    return files
  }
  async function save(part: Part, bytes: ArrayBuffer, scope: AbortSignal) {
    scope.throwIfAborted()
    await store.put(part.hash, bytes)
    const saved = await store.get(part.hash)
    if (!(await validWeight(part, saved)))
      throw new AudioSetupError('本机模型缓存校验失败，请检查磁盘空间后重试。')
  }
  async function collect(id: ModelId, signal: AbortSignal, download: boolean, report?: Report) {
    return locked(id, signal, async () => {
      const primary = variants(id)[0]
      report?.({ id, phase: 'checking', loaded: 0, size: modelSize(primary) })
      // A valid offline variant wins over every network source. Never mix
      // different versions of an encoder, decoder, joiner and vocabulary.
      const candidates = new Map<Model, Weights>()
      for (const model of variants(id)) {
        const files = await cached(model, signal)
        signal.throwIfAborted()
        if (model.parts.every((p) => !!files[p.key])) {
          const size = modelSize(model)
          report?.({ id, phase: 'ready', size, loaded: size })
          return files
        }
        candidates.set(model, files)
      }
      if (!download) return
      const emit = (source: Source, size: number) => {
        let last = ''
        return (phase: Progress['phase'], loaded: number) => {
          const tag = phase + Math.floor((100 * loaded) / size)
          if (!signal.aborted && last !== tag) {
            last = tag
            report?.({ id, source, phase, size, loaded })
          }
        }
      }
      if (id === 'zipformer' || id === 'stream') {
        // KWS has a separately pinned ModelScope variant below. Streaming ASR
        // uses the same archive on both hosts, with identical per-file hashes.
        const stream = id === 'stream'
        const archive = stream ? streamArchive : zipArchive
        const model = stream ? catalog.stream : officialZip
        for (const mirror of stream ? [false, true] : [false]) {
          const update = emit(mirror ? 'gh-proxy.com' : '官方', archive.size)
          let files: Weights
          try {
            const data = await checkedDownload(
              archive,
              signal,
              (scope) => (stream ? requestStreamAsr(scope, mirror) : requestZip(scope)),
              (n) => update('downloading', n),
              stream ? 600000 : 43000,
            )
            update('verifying', archive.size)
            files = await extract(
              load,
              data,
              AbortSignal.any([signal, AbortSignal.timeout(stream ? 120000 : 20000)]),
              stream ? 'stream' : 'official',
            )
            for (const part of model.parts) {
              if (!(await validWeight(part, files[part.key]?.buffer))) throw damaged()
            }
          } catch (error) {
            signal.throwIfAborted()
            if (mirror) throw error
            continue
          }
          for (const part of model.parts) await save(part, files[part.key]!.buffer, signal)
          update('ready', archive.size)
          return files
        }
      }
      const model = catalog[id]
      const files = candidates.get(model)!
      const size = modelSize(model)
      const totals = new Map<Part, number>()
      for (const p of model.parts) if (files[p.key]) totals.set(p, p.size)
      const total = () => Array.from(totals.values()).reduce((a, b) => a + b, 0)
      const controller = new AbortController()
      const scope = AbortSignal.any([controller.signal, signal])
      let error: unknown
      let source: Source = id === 'zipformer' ? 'ModelScope' : '官方'
      let update = emit(source, size)
      const jobs = model.parts
        .filter((p) => !files[p.key])
        .map(async (part) => {
          try {
            for (const [i, url] of part.urls.entries()) {
              scope.throwIfAborted()
              if (i > 0) {
                source = id === 'speaker' ? 'gh-proxy.com' : 'ModelScope'
                update = emit(source, size)
              }
              let bytes: ArrayBuffer
              try {
                bytes = await checkedDownload(
                  part,
                  scope,
                  (request) => {
                    if (id === 'silero' && i === 1) return requestZip(request, true)
                    if (id === 'speaker') return requestVoice(request, i === 1)
                    return fetchFile(url, {
                      method: 'GET',
                      mode: 'cors',
                      credentials: 'omit',
                      cache: 'no-store',
                      referrerPolicy: 'no-referrer',
                      signal: request,
                    })
                  },
                  (n) => {
                    totals.set(part, n)
                    update('downloading', total())
                  },
                )
              } catch (e) {
                scope.throwIfAborted()
                if (i + 1 === part.urls.length) throw e
                continue
              }
              if (total() === size) update('verifying', size)
              await save(part, bytes, scope)
              files[part.key] = new Uint8Array(bytes)
              return
            }
            throw unavailable()
          } catch (e) {
            if (!controller.signal.aborted) {
              error = e
              controller.abort()
            }
          }
        })
      await Promise.all(jobs)
      signal.throwIfAborted()
      if (controller.signal.aborted) throw error
      update('ready', size)
      return files
    })
  }
  function translate(error: unknown, scope: AbortSignal): never {
    scope.throwIfAborted()
    if (error instanceof AudioSetupError) throw error
    throw new AudioSetupError('无法准备本机语音模型，请打开「语音设置」检查下载状态。')
  }
  async function ensure(settings: AudioSettings, signal: AbortSignal, report?: Report): Promise<Weights> {
    const scope = AbortSignal.any([signal, lifetime])
    const weights: Weights = {}
    try {
      for (const id of selectedModels(settings)) {
        Object.assign(weights, await collect(id, scope, true, report))
      }
      scope.throwIfAborted()
      return weights
    } catch (e) {
      return translate(e, scope)
    }
  }
  const controls = {
    list: () =>
      Object.values(catalog).map((m) => ({
        id: m.id,
        label: m.label,
        size:
          m.id === 'zipformer' ? zipArchive.size : m.id === 'stream' ? streamArchive.size : modelSize(m),
      })),
    async ready(id: ModelId, signal: AbortSignal) {
      const scope = AbortSignal.any([signal, lifetime])
      try {
        return !!(await collect(id, scope, false))
      } catch (e) {
        return translate(e, scope)
      }
    },
    async download(id: ModelId, signal: AbortSignal, report?: Report) {
      const scope = AbortSignal.any([signal, lifetime])
      try {
        await collect(id, scope, true, report)
      } catch (e) {
        translate(e, scope)
      }
    },
    async remove(id: ModelId, signal: AbortSignal) {
      const scope = AbortSignal.any([signal, lifetime])
      try {
        await locked(id, scope, async () => {
          for (const model of variants(id))
            for (const part of model.parts) {
              scope.throwIfAborted()
              await store.remove(part.hash)
            }
        })
      } catch (e) {
        translate(e, scope)
      }
    },
  }
  return { ensure, controls }
}
