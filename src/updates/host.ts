// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { indexURL, latest, updatePath, updateTag, type Release } from './catalog.ts'
import { isRecord } from '../voice-contract.ts'

async function download(signal: AbortSignal, get: typeof fetch) {
  const response = await get(indexURL, {
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw Error('Index unavailable')
  }
  const reader = response.body.getReader(),
    bytes = new Uint8Array(256 * 1024)
  let used = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (used + value.length > bytes.length) throw Error('Index too large')
      bytes.set(value, used)
      used += value.length
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const item = latest(JSON.parse(new TextDecoder().decode(bytes.subarray(0, used))))
  if (!item) throw Error('No release')
  return item
}

export function updateHandler(
  lifetime: AbortSignal,
  get: typeof fetch = globalThis.fetch,
  installed = import.meta.url.includes('/node_modules/'),
) {
  let pending: Promise<Release> | undefined
  let checked = -Infinity
  let cached: Release | undefined
  const reply = (value: object) => Response.json(value, { headers: { 'cache-control': 'no-store' } })
  return async (request: Request) => {
    const url = new URL(request.url)
    const deny = () => new Response(null, { status: 403 })
    if (
      lifetime.aborted ||
      request.signal.aborted ||
      request.method !== 'POST' ||
      url.pathname !== updatePath ||
      url.search ||
      request.headers.get('x-xiaozhi-voice') !== updateTag ||
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      !request.headers.get('content-type')?.startsWith('application/json') ||
      Number(request.headers.get('content-length')) > 128
    )
      return deny()
    const body = await request.text()
    if (body.length > 128 || request.signal.aborted || lifetime.aborted) return deny()
    let data: unknown
    try {
      data = JSON.parse(body)
    } catch {
      return deny()
    }
    if (!isRecord(data) || Object.keys(data).length !== 1) return deny()
    if (data.op === 'preferences') return reply({ ok: true, installed })
    if (data.op !== 'check') return deny()
    if (!pending && Date.now() - checked >= 15000) {
      checked = Date.now()
      cached = undefined
      pending = download(AbortSignal.any([lifetime, AbortSignal.timeout(9000)]), get).finally(() => {
        pending = undefined
      })
    }
    try {
      if (pending) cached = await pending
      if (lifetime.aborted || request.signal.aborted) return deny()
      if (cached) return reply({ ok: true, release: cached })
    } catch {
      /* Network details stay on the host. */
    }
    return reply({ ok: false })
  }
}
