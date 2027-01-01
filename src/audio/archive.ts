// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import {
  MODEL_PATH,
  MODEL_TAG,
  MODEL_VAD_TAG,
  MODEL_SPEAKER_TAG,
  MODEL_STREAM_TAG,
  MODEL_STREAM_MIRROR_TAG,
  MODEL_SPEAKER_MIRROR_TAG,
} from '../voice-contract.ts'
import { catalog } from './catalog.ts'
import { zipArchive } from './zipformer.ts'
import { streamArchive } from './stream-asr.ts'
import { runtime, type LoadAudio } from './engine.ts'
import { unpack, type Weights } from './protocol.ts'
import { localOrigin } from '../origin.ts'

/** Old DSH processes can retain an earlier base plugin until their next
 * restart. In that case attempt the official release directly before falling
 * back to ModelScope. Desktop may deny a direct GitHub Release under CORS. */
export async function requestOfficial(signal: AbortSignal, mirror = false) {
  if (window !== window.top || !localOrigin(new URL(location.href))) throw Error()
  const options = { signal, cache: 'no-store', referrerPolicy: 'no-referrer' } as const
  const result = await fetch('.' + MODEL_PATH, {
    ...options,
    method: 'POST',
    redirect: 'error',
    credentials: 'same-origin',
    headers: { 'x-xiaozhi-voice': mirror ? MODEL_VAD_TAG : MODEL_TAG },
  })
  if (
    result.status === 404 ||
    result.status === 405 ||
    result.headers.get('content-type')?.includes('text/html')
  ) {
    await result.body?.cancel()
    return fetch(mirror ? catalog.silero.parts[0].urls[1] : zipArchive.url, {
      ...options,
      credentials: 'omit',
      mode: 'cors',
    })
  }
  return result
}

export async function unpackOfficial(
  load: LoadAudio | undefined,
  archive: ArrayBuffer,
  signal: AbortSignal,
  kind: 'official' | 'stream' = 'official',
) {
  signal.throwIfAborted()
  const { bytes } = await runtime(load)
  signal.throwIfAborted()
  const source = unpack(bytes)[3]
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  let worker: Worker | undefined
  try {
    const task = (worker = new Worker(url, { name: 'xiaozhi-zipformer-unpack' }))
    return await new Promise<Weights>((resolve, reject) => {
      const abort = () => reject(signal.reason)
      const done = (data?: Weights) => {
        signal.removeEventListener('abort', abort)
        if (data && !signal.aborted) resolve(data)
        else reject(Error())
      }
      signal.addEventListener('abort', abort, { once: true })
      task.onmessage = ({ data }) => done(data)
      task.onerror = task.onmessageerror = () => done()
      task.postMessage({ kind, data: new Uint8Array(archive) }, [archive])
    })
  } finally {
    URL.revokeObjectURL(url)
    worker?.terminate()
  }
}

/** Relay a pinned GitHub Release asset through the host (CORS on DSH desktop);
 * falls back to a direct fetch on older DSH processes. */
async function relayOrDirect(signal: AbortSignal, url: string, tag: string): Promise<Response> {
  const options = { signal, cache: 'no-store', referrerPolicy: 'no-referrer' } as const
  const direct = () => fetch(url, { ...options, credentials: 'omit', mode: 'cors' })
  if (window !== window.top || !localOrigin(new URL(location.href))) return direct()
  try {
    const result = await fetch('.' + MODEL_PATH, {
      ...options,
      method: 'POST',
      redirect: 'error',
      credentials: 'same-origin',
      headers: { 'x-xiaozhi-voice': tag },
    })
    if (
      ![403, 404, 405].includes(result.status) &&
      !result.headers.get('content-type')?.includes('text/html')
    )
      return result
    await result.body?.cancel()
  } catch {
    signal.throwIfAborted()
    throw Error('本机模型下载接口不可用')
  }
  return direct()
}

/** Speaker model (CAM++), relayed through the host. */
export function requestSpeaker(signal: AbortSignal, mirror = false): Promise<Response> {
  return relayOrDirect(
    signal,
    catalog.speaker.parts[0].urls[mirror ? 1 : 0],
    mirror ? MODEL_SPEAKER_MIRROR_TAG : MODEL_SPEAKER_TAG,
  )
}

/** Streaming Zipformer archive, relayed through the host. */
export function requestStream(signal: AbortSignal, mirror = false): Promise<Response> {
  return relayOrDirect(
    signal,
    mirror ? streamArchive.mirror : streamArchive.url,
    mirror ? MODEL_STREAM_MIRROR_TAG : MODEL_STREAM_TAG,
  )
}
