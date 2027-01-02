// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test from 'node:test'
import { announceStandby } from '../src/audio/standby.ts'
import { defaults } from '../src/audio/settings.ts'
import type { Playback } from '../src/audio/playback.ts'

test('待唤醒只走本机回声参考，迟到的合成结果和过期的音频都不播放', async () => {
  for (const when of ['synthesis', 'decode', 'playing', 'muted']) {
    const run = new AbortController()
    const events: string[] = []
    const bus = {}
    const output = {
      bus,
      context: {
        state: 'running',
        async decodeAudioData() {
          if (when === 'decode') run.abort()
          return {}
        },
        createBufferSource: () => ({
          connect(to: unknown) {
            assert.equal(to, bus)
          },
          start() {
            events.push('start')
          },
          stop() {
            events.push('stop')
          },
          disconnect() {
            events.push('disconnect')
          },
        }),
      },
    } as unknown as Playback
    await announceStandby(
      async (request) => {
        events.push(request.op)
        if (when === 'synthesis') run.abort()
        return { ok: true, data: 'AQ==' }
      },
      output,
      run.signal,
      () => when !== 'muted',
      defaults.localVoice,
      'zh',
    )
    run.abort()
    assert.deepEqual(
      events,
      when === 'playing' ? ['speak', 'start', 'stop', 'disconnect'] : when === 'muted' ? [] : ['speak'],
      when,
    )
  }
})
