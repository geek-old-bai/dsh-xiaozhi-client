// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

export function localOrigin(location: Pick<URL, 'protocol' | 'host'>): string | undefined {
  if (location.protocol === 'dsh-app:' && location.host === 'app') return 'dsh-app://app'
  if (location.protocol === 'http:' && /^(?:127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(location.host))
    return 'http://' + location.host
  return undefined
}
