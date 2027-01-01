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
} from '../voice-contract.ts'
import { catalog } from './catalog.ts'
import { zipArchive } from './zipformer.ts'
import { streamArchive } from './stream-asr.ts'

const policy = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const failure = (status: number) => new Response(null, { status, headers: policy })
/** CORS blocks GitHub Releases and the ModelScope VAD mirror on DSH.
 * Only relay two pinned public resources, never a URL or headers supplied by a renderer. */
export function createModelHandler(lifetime: AbortSignal, get: typeof fetch = fetch) {
  const probe = voiceHandler(MODEL_PROBE_TAG, 64, async () => undefined, lifetime)
  return async (request: Request) => {
    const url = new URL(request.url)
    const site = request.headers.get('sec-fetch-site')
    const tag = request.headers.get('x-xiaozhi-voice')
    // A probe never triggers the download path, even for an older client.
    if (tag === MODEL_PROBE_TAG && url.pathname === MODEL_PATH) return probe(request)
    const mirror = tag === MODEL_VAD_TAG
    const speaker = tag === MODEL_SPEAKER_TAG
    const stream = tag === MODEL_STREAM_TAG
    const vad = catalog.silero.parts[0]
    const voice = catalog.speaker.parts[0]
    const { size } = stream ? streamArchive : speaker ? voice : mirror ? vad : zipArchive
    if (
      request.method !== 'POST' ||
      url.pathname !== MODEL_PATH ||
      url.search ||
      (!mirror && !speaker && !stream && tag !== MODEL_TAG) ||
      (site !== null && site !== 'same-origin') ||
      Number(request.headers.get('content-length')) !== 0 ||
      request.signal.aborted ||
      lifetime.aborted
    )
      return failure(403)
    try {
      if ((await request.arrayBuffer()).byteLength) return failure(400)
      const stop = new AbortController()
      const signal = AbortSignal.any([
        lifetime,
        request.signal,
        stop.signal,
        AbortSignal.timeout(stream ? 600000 : 40000),
      ])
      const opts: RequestInit = {
        method: 'GET',
        redirect: 'manual',
        signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      }
      let response = await get(
        stream ? streamArchive.url : speaker ? voice.urls[0] : mirror ? vad.urls[1] : zipArchive.url,
        opts,
      )
      if ((speaker || stream || !mirror) && [301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel()
        const redirect = new URL(response.headers.get('location') || '')
        if (
          redirect.origin !== 'https://release-assets.githubusercontent.com' ||
          redirect.username ||
          redirect.password ||
          !redirect.pathname.startsWith('/github-production-release-asset/')
        )
          return failure(502)
        response = await get(redirect.href, opts)
      }
      if (
        response.status !== 200 ||
        !response.body ||
        Number(response.headers.get('content-length')) !== size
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
