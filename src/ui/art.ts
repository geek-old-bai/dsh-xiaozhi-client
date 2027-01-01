// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

// Original vector artwork for the client panel. No remote fonts or images.
const paths = {
  link: 'M10 13a5 5 0 0 0 7.2.1l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7M14 11a5 5 0 0 0-7.2-.1l-3 3A5 5 0 0 0 11 21l1.7-1.7',
  chat: 'M20 11.5a8.5 8.5 0 0 1-8.7 8.4c-1.2 0-2.5-.3-3.5-.7L3 20.5l1.5-4.3A8.5 8.5 0 1 1 20 11.5ZM8 10h8M8 14h5',
  broom: 'M15 10l6-7m-9 6 5 5m-9 5 3-4M3 17c5 0 6-9 10-7l3 3c2 2 1 5-1 7H7Z',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6',
  micOff:
    'M3 3l18 18M9 5a3 3 0 0 1 6 0v6M9 9v3a3 3 0 0 0 5 2M5 11v1a7 7 0 0 0 12 5M19 12v-1M12 19v3M9 22h6',
  sound: 'M4 9h4l5-5v16l-5-5H4zM16 9q3 3 0 6M19 6q6 6 0 12',
  mute: 'M4 9h4l5-5v16l-5-5H4zM17 10l5 5m0-5-5 5',
  stop: 'M7 5h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V7q0-2 2-2Z',
  send: 'M12 20V4m-7 7 7-7 7 7',
  close: 'M5 5l14 14M5 19 19 5',
  chevron: 'M9 6l6 6-6 6',
  test: 'M5 12l4 4L19 6',
  star: 'M12 2l3.1 6.5 7.1 1-5.1 5.1 1.2 7L12 18.2l-6.3 3.4 1.2-7-5.1-5.1 7.1-1Z',
  keyboard: 'M3 5h18v14H3zM6 9h.4m3.2 0h.4m3.2 0h.4m3.2 0h.4M6 12h.4m3.2 0h.4m3.2 0h.4m3.2 0h.4M9 15h6',
  voice: 'M3 11v2m4-6v10m5-14v18m5-15v12m4-8v4',
  pause: 'M8 5v14m8-14v14',
  play: 'M7 4v16l12-8Z',
  device: 'M4 9h16v11H4zM12 9V5M10 3h4M2 13v3m20-3v3M9 13v2m6-2v2',
  lock: 'M6 10h12v10H6zM8 10V7a4 4 0 0 1 8 0v3M12 14v2',
}
export function icon(name: keyof typeof paths, size = 19) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${name === 'stop' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
}
