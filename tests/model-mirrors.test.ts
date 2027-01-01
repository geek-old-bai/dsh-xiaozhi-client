// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelManager } from '../src/audio/models.ts'
import { catalog } from '../src/audio/catalog.ts'
import { createModelHandler } from '../src/audio/model-host.ts'
import { fetchModel } from '../src/audio/model-sources.ts'
import { streamArchive } from '../src/audio/stream-asr.ts'
import { mkdtemp, readdir, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { kokoroArchive, startKokoroInstall, kokoroStatus } from '../src/audio/kokoro-host.ts'
import { MODEL_PATH, MODEL_SPEAKER_MIRROR_TAG, MODEL_STREAM_MIRROR_TAG } from '../src/voice-contract.ts'

const store = {
  get: async () => undefined,
  put: async () => assert.fail('invalid bytes reached storage'),
  remove: async () => {},
}
const failed = () => new Response(null, { status: 503 })

for (const id of ['silero', 'zipformer', 'speaker', 'stream'] as const) {
  test(id + ' tries official first, then its pinned mirror and never caches errors', async () => {
    const log: string[] = []
    const life = new AbortController()
    const request = async (_signal: AbortSignal, mirror = false) => {
      log.push(mirror ? 'mirror' : 'official')
      return failed()
    }
    const m = createModelManager(life.signal, undefined, {
      store,
      archive: request,
      speaker: request,
      stream: request,
      fetchFile: async (url) => {
        log.push(new URL(url).hostname === 'modelscope.cn' ? 'mirror' : 'official')
        return failed()
      },
    })
    const sources = new Set<string>()
    await assert.rejects(
      m.controls.download(id, life.signal, (p) => {
        if (p.source) sources.add(p.source)
      }),
    )
    assert.deepEqual(log, ['official', ...Array(id === 'zipformer' ? 4 : 1).fill('mirror')])
    assert.deepEqual(
      [...sources],
      ['官方', id === 'silero' || id === 'zipformer' ? 'ModelScope' : 'gh-proxy.com'],
    )
  })
}

test('cancelling a request does not start the mirror', async () => {
  const life = new AbortController()
  const calls: boolean[] = []
  const m = createModelManager(life.signal, undefined, {
    store,
    stream: async (_, mirror = false) => {
      calls.push(mirror)
      life.abort()
      return failed()
    },
  })
  await assert.rejects(m.controls.download('stream', life.signal), { name: 'AbortError' })
  assert.deepEqual(calls, [false])
})

test('corrupt official weights retry a verified mirror once, then reuse cache', async (t) => {
  const part = catalog.speaker.parts[0]
  const original = { ...part }
  t.after(() => {
    Object.assign(part, original)
  })
  part.size = 3
  part.hash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  const life = new AbortController()
  const calls: boolean[] = []
  let saved: ArrayBuffer | undefined
  const m = createModelManager(life.signal, undefined, {
    store: {
      ...store,
      get: async () => saved,
      put: async (_, bytes) => {
        saved = bytes
      },
    },
    speaker: async (_, mirror = false) => {
      calls.push(mirror)
      return new Response(mirror ? 'abc' : 'bad')
    },
  })
  await m.controls.download('speaker', life.signal)
  await m.controls.download('speaker', life.signal)
  assert.deepEqual(calls, [false, true])
  assert.equal(new TextDecoder().decode(saved), 'abc')
})

test('pinned mirror tags accept neither custom URLs nor cross-site requests', async () => {
  const log: string[] = []
  const handler = createModelHandler(new AbortController().signal, async (url, init) => {
    log.push(String(url))
    assert.equal(init?.credentials, 'omit')
    return failed()
  })
  for (const tag of [MODEL_SPEAKER_MIRROR_TAG, MODEL_STREAM_MIRROR_TAG]) {
    const relay = (suffix = '', site = 'same-origin') =>
      handler(
        new Request('http://localhost' + MODEL_PATH + suffix, {
          method: 'POST',
          headers: { 'x-xiaozhi-voice': tag, 'sec-fetch-site': site },
        }),
      )
    assert.equal((await relay('?url=https://example.org')).status, 403)
    assert.equal((await relay('', 'cross-site')).status, 403)
    assert.equal((await relay()).status, 502)
  }
  assert.deepEqual(log, [catalog.speaker.parts[0].urls[1], streamArchive.mirror])
  for (const [url, mirror] of [
    catalog.speaker.parts[0].urls,
    [streamArchive.url, streamArchive.mirror],
    [kokoroArchive.url, kokoroArchive.mirror],
  ]) {
    assert.equal(mirror, 'https://gh-proxy.com/' + url)
  }
})

test('only an official release can redirect to a GitHub release asset', async () => {
  const calls: string[] = []
  const asset = 'https://release-assets.githubusercontent.com/github-production-release-asset/123/456'
  const get: typeof fetch = async (url) => {
    calls.push(String(url))
    return url === asset ? new Response('ok') : Response.redirect(asset)
  }
  const signal = new AbortController().signal
  assert.equal(await (await fetchModel(kokoroArchive.url, signal, get)).text(), 'ok')
  await assert.rejects(fetchModel(kokoroArchive.mirror, signal, get))
  assert.deepEqual(calls, [kokoroArchive.url, asset, kokoroArchive.mirror])
})

test('Kokoro tries its fixed mirror after a truncated download, discards both invalid files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'xiaozhi-mirror-'))
  const oldRoot = process.env.XIAOZHI_KOKORO_ROOT
  const oldModel = process.env.XIAOZHI_KOKORO_MODEL
  const original = globalThis.fetch
  t.after(async () => {
    globalThis.fetch = original
    if (oldRoot === undefined) delete process.env.XIAOZHI_KOKORO_ROOT
    else process.env.XIAOZHI_KOKORO_ROOT = oldRoot
    if (oldModel !== undefined) process.env.XIAOZHI_KOKORO_MODEL = oldModel
    await rmdir(root)
  })
  process.env.XIAOZHI_KOKORO_ROOT = root
  delete process.env.XIAOZHI_KOKORO_MODEL
  const requests: string[] = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return new Response('incomplete')
  }
  startKokoroInstall()
  startKokoroInstall()
  for (let i = 0; i < 500 && kokoroStatus().installing; i++) await sleep(10)
  assert.equal(kokoroStatus().phase, 'error')
  assert.deepEqual(requests, [kokoroArchive.url, kokoroArchive.mirror])
  assert.deepEqual(await readdir(root), [])
})
