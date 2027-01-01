// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { voiceHandler } from '../voice-host.ts'
import {
  MODEL_PATH,
  MODEL_TAG,
  MODEL_VAD_TAG,
  MODEL_SPEAKER_TAG,
  MODEL_STREAM_TAG,
  MODEL_PROBE_TAG,
  MODEL_STREAM_MIRROR_TAG,
  MODEL_SPEAKER_MIRROR_TAG,
} from '../voice-contract.ts'
import { fetchModel } from './model-sources.ts'
import { catalog } from './catalog.ts'
import { zipArchive } from './zipformer.ts'
import { streamArchive } from './stream-asr.ts'

const policy = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const failure = (status: number) => new Response(null, { status, headers: policy })
/** CORS blocks GitHub Releases and the ModelScope VAD mirror on DSH.
 * Only relay pinned public resources, never a URL or headers supplied by a renderer. */
export function createModelHandler(lifetime: AbortSignal, get: typeof fetch = fetch) {
  const probe = voiceHandler(MODEL_PROBE_TAG, 64, async () => undefined, lifetime)
  const vad = catalog.silero.parts[0]
  const speaker = catalog.speaker.parts[0]
  const assets = new Map<string, { url: string; size: number }>([
    [MODEL_TAG, zipArchive],
    [MODEL_VAD_TAG, { url: vad.urls[1], size: vad.size }],
    [MODEL_SPEAKER_TAG, { url: speaker.urls[0], size: speaker.size }],
    [MODEL_SPEAKER_MIRROR_TAG, { url: speaker.urls[1], size: speaker.size }],
    [MODEL_STREAM_TAG, streamArchive],
    [MODEL_STREAM_MIRROR_TAG, { url: streamArchive.mirror, size: streamArchive.size }],
  ])
  return async (request: Request) => {
    const url = new URL(request.url)
    const site = request.headers.get('sec-fetch-site')
    const tag = request.headers.get('x-xiaozhi-voice')
    // A probe never triggers the download path, even for an older client.
    if (tag === MODEL_PROBE_TAG && url.pathname === MODEL_PATH) return probe(request)
    const asset = assets.get(tag ?? '')
    if (
      request.method !== 'POST' ||
      url.pathname !== MODEL_PATH ||
      url.search ||
      !asset ||
      (site !== null && site !== 'same-origin') ||
      Number(request.headers.get('content-length')) !== 0 ||
      request.signal.aborted ||
      lifetime.aborted
    )
      return failure(403)
    const { size } = asset
    const stream = tag === MODEL_STREAM_TAG || tag === MODEL_STREAM_MIRROR_TAG
    try {
      if ((await request.arrayBuffer()).byteLength) return failure(400)
      const stop = new AbortController()
      const signal = AbortSignal.any([
        lifetime,
        request.signal,
        stop.signal,
        AbortSignal.timeout(stream ? 600000 : 40000),
      ])
      const response = await fetchModel(asset.url, signal, get)
      if (
        response.status !== 200 ||
        !response.body ||
        (response.headers.has('content-length') && Number(response.headers.get('content-length')) !== size)
      ) {
        await response.body?.cancel()
        return failure(502)
      }
      // Keep the DSH loop responsive. Integrity and bounded unpacking run in
      // the renderer before any ONNX bytes can enter its local cache.
      let received = 0
      const reader = response.body.getReader()
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            signal.throwIfAborted()
            const { done, value } = await reader.read()
            if (done) {
              if (received !== size) throw Error()
              controller.close()
              return
            }
            received += value.byteLength
            if (received > size) throw Error()
            controller.enqueue(value)
          } catch {
            stop.abort()
            controller.error(new Error('模型下载中断'))
          }
        },
        cancel() {
          stop.abort()
          return reader.cancel().catch(() => {})
        },
      })
      return new Response(body, {
        headers: { ...policy, 'content-type': 'application/octet-stream', 'content-length': String(size) },
      })
    } catch {
      return failure(502)
    }
  }
}
