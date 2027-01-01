// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { NativeBridge } from '../native.ts'
import type { Downlink, Uplink } from '../audio/codec.ts'
import type { Status } from '../device/session.ts'

/** Explicit push-to-talk for the selected loopback OTA endpoint. */
export function attachCall(
  root: ShadowRoot,
  core: Pick<import('../service.ts').XiaozhiService, 'Downlink' | 'Uplink' | 'pushToTalk' | 'message'>,
  lifetime: AbortSignal,
  before: () => void,
  invoke: NativeBridge,
) {
  const button = root.querySelector<HTMLButtonElement>('#sendVoice')!
  const hint = root.querySelector<HTMLElement>('#endpoint')!
  const dialog = root.querySelector<HTMLDialogElement>('#device')!
  let format: Status['format']
  let seq = 0,
    recording = false,
    waiting = false,
    active = false
  let mic: AbortController | undefined
  let sender: Uplink | undefined, player: Downlink | undefined
  let deadline = 0
  function reset(abort = true) {
    ++seq
    clearTimeout(deadline)
    mic?.abort()
    mic = undefined
    sender?.close()
    sender = undefined
    player?.close()
    player = undefined
    if (abort && active) void invoke({ op: 'abort' })
    active = waiting = recording = false
    button.disabled = false
    button.setAttribute('aria-pressed', 'false')
    button.textContent = '说一句给本机服务'
  }
  function failed() {
    reset()
    hint.textContent = '语音传输未完成。请检查麦克风授权及浏览器的 Opus 支持。'
  }
  function arm(timeout: number, run: () => void) {
    clearTimeout(deadline)
    deadline = window.setTimeout(run, timeout)
  }
  async function finish() {
    if (!recording) return
    const token = seq
    recording = false
    button.disabled = true
    button.setAttribute('aria-pressed', 'false')
    mic?.abort()
    mic = undefined
    clearTimeout(deadline)
    try {
      await sender?.finish()
      if (token !== seq) return
      const res = await invoke({ op: 'finish' })
      // A very fast local peer can finish its entire reply before the binding resolves.
      if (token !== seq || !active) return
      if (!res.ok) throw Error()
      if (!waiting) {
        waiting = true
        hint.textContent = '语音已发送，正在等待本机回复。'
        arm(18000, () => {
          reset()
          hint.textContent = '等待语音回复超时，已结束本次通话。'
        })
      }
      button.disabled = false
      button.textContent = '停止通话'
    } catch {
      if (token === seq) failed()
    }
  }
  async function start() {
    if (!format) return
    before()
    reset()
    const token = seq
    const error = () => {
      if (token === seq) failed()
    }
    const controller = (mic = new AbortController())
    button.disabled = true
    hint.textContent = '请允许使用麦克风，再说一句话。'
    try {
      player = new core.Downlink(format.sampleRate, format.frameMs, error)
      sender = new core.Uplink(async (data) => {
        if (seq === token && !(await invoke({ op: 'opus', data })).ok) throw Error()
      }, error)
      await core.pushToTalk(
        controller.signal,
        (frame) => {
          if (seq !== token || !recording) return
          try {
            sender?.write(frame)
          } catch {
            error()
          }
        },
        error,
      )
      if (seq !== token) return
      active = true
      const result = await invoke({ op: 'listen' })
      if (seq !== token) return
      if (!result.ok) throw Error()
      recording = true
      button.disabled = false
      button.textContent = '说完了'
      button.setAttribute('aria-pressed', 'true')
      hint.textContent = '正在向指定的本机服务发送语音，最长 15 秒。'
      arm(15000, () => void finish())
    } catch (reason) {
      if (token !== seq) return
      error()
      const message = core.message(reason)
      if (message) hint.textContent = message
    }
  }
  button.onclick = () => {
    if (recording) void finish()
    else if (waiting) {
      reset()
      hint.textContent = '已停止通话。'
    } else void start()
  }
  window.addEventListener(
    'xiaozhi:device',
    ({ detail: event }) => {
      if (event.type === 'state') {
        format = event.format
        if (!format) reset(false)
        return
      }
      if (!active) return
      if (event.type === 'audio') {
        try {
          player?.read(event.data)
        } catch {
          failed()
        }
      } else if (event.type === 'caption') {
        hint.textContent = (event.speaker === 'child' ? '你说“' : '小智说“') + event.text + '”'
      } else if (event.type === 'speaking') {
        waiting = true
        if (event.active) {
          button.textContent = '停止通话'
          arm(60000, () => reset())
        } else {
          // Keep stop available while the last decoded audio drains. Never revive an old turn.
          const token = seq
          active = false
          button.disabled = false
          button.textContent = '停止通话'
          arm(12500, () => reset(false))
          void player
            ?.drain()
            .then(() => {
              if (seq !== token) return
              if (!hint.textContent?.startsWith('小智说')) hint.textContent = '本次通话已结束。'
              reset(false)
            })
            .catch(() => {
              if (seq === token) failed()
            })
        }
      }
    },
    { signal: lifetime },
  )
  dialog.addEventListener(
    'close',
    () => {
      reset()
      if (format)
        hint.textContent =
          '小智已连接 · Opus 单声道 · ' + format.sampleRate + ' Hz · ' + format.frameMs + ' ms'
    },
    { signal: lifetime },
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) reset()
    },
    { signal: lifetime },
  )
  lifetime.addEventListener('abort', () => reset(), { once: true })
  return reset
}
