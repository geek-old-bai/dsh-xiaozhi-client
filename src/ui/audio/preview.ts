// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../../service.ts'
import { current } from '../../locale/current.ts'

/** Test only the explicitly selected local engine. No microphone, task text or device session. */
export function attachVoicePreview(dialog: HTMLDialogElement, core: XiaozhiService, signal: AbortSignal) {
  const button = dialog.querySelector<HTMLButtonElement>('#apTryVoice')!
  const state = dialog.querySelector<HTMLElement>('#apTryState')!
  const select = dialog.querySelector<HTMLSelectElement>('#apLocalVoice')!
  let active: AbortController | undefined
  function stop(message = '') {
    active?.abort()
    active = undefined
    state.textContent = message
    button.textContent = '试听'
  }
  button.onclick = async () => {
    if (active) return stop()
    const run = (active = new AbortController())
    button.textContent = '停止试听'
    state.textContent = '正在合成试听语音…'
    let failure = '播放失败，请检查音频输出。'
    try {
      const audio = new AudioContext()
      run.signal.addEventListener('abort', () => void audio.close().catch(() => {}), { once: true })
      await audio.resume()
      if (run.signal.aborted) return
      const en = current() !== 'zh'
      failure = '语音合成失败，请检查朗读引擎。'
      const reply = await core.speech(
        {
          op: 'speak',
          language: en ? 'en-US' : 'zh-CN',
          text: en ? 'Hello, this is the voice preview.' : '你好，这是本机朗读试听。',
          ...(select.value === 'kokoro' ? { engine: 'kokoro' as const } : {}),
        },
        run.signal,
      )
      if (run.signal.aborted) return
      if (!reply.ok || !reply.data) return stop(reply.message || failure)
      failure = '播放失败，请检查音频输出。'
      const buffer = await audio.decodeAudioData(
        Uint8Array.from(atob(reply.data), (c) => c.charCodeAt(0)).buffer,
      )
      if (run.signal.aborted) return
      const player = audio.createBufferSource()
      player.buffer = buffer
      player.connect(audio.destination)
      player.onended = () => {
        if (!run.signal.aborted) stop('试听完成')
      }
      player.start()
    } catch {
      if (!run.signal.aborted) stop(failure)
    }
  }
  const cancel = () => stop()
  select.addEventListener('change', cancel, { signal })
  dialog.addEventListener('close', cancel, { signal })
  signal.addEventListener('abort', cancel, { once: true })
  return cancel
}
