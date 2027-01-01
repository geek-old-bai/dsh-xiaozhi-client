// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

/** Only called with release paths from the built-in manifest. */
export function releaseSources(path: string) {
  const url = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/' + path
  return [url, 'https://gh-proxy.com/' + url] as const
}

/** Host requests carry no DSH headers or cookies. Only GitHub releases may redirect. */
export async function fetchModel(url: string, signal: AbortSignal, get: typeof fetch = fetch) {
  const options: RequestInit = {
    method: 'GET',
    redirect: 'manual',
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  }
  const response = await get(url, options)
  if (![301, 302, 303, 307, 308].includes(response.status)) return response
  await response.body?.cancel()
  const redirect = new URL(response.headers.get('location') || '')
  if (
    !url.startsWith('https://github.com/k2-fsa/sherpa-onnx/releases/download/') ||
    redirect.origin !== 'https://release-assets.githubusercontent.com' ||
    redirect.username ||
    redirect.password ||
    !redirect.pathname.startsWith('/github-production-release-asset/')
  )
    throw Error('模型下载重定向无效')
  return get(redirect.href, options)
}
