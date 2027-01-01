// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../service.ts'
import type { PanelContext, PanelState } from '../../types/ui.d.ts'
import { GET_CODE, CHECK_BINDING, displayMs } from '../activation-contract.ts'

export function controller(core: XiaozhiService, signal: AbortSignal): PanelContext {
  let notice = ''
  let settings = core.defaults
  try {
    settings = core.readSettings()
  } catch {
    notice = '请检查语音设置。'
  }
  let state: Readonly<PanelState> = Object.freeze({
    phase: 'idle',
    typed: false,
    armed: false,
    word: settings.word,
    vad: settings.vad,
    wake: settings.wake,
    echo: settings.echo,
    message: notice,
    binding: 'unknown',
    code: '',
    userText: '',
    assistantText: '',
    history: Object.freeze([]),
  })
  const listeners = new Set<(s: Readonly<PanelState>) => void>()
  function publish(change: Partial<PanelState>) {
    if (signal.aborted) return
    state = Object.freeze({ ...state, ...change })
    for (const fn of listeners) {
      try {
        fn(state)
      } catch {
        console.warn('Xiaozhi UI listener failed')
      }
    }
  }
  let session: AbortController | undefined
  let call: ReturnType<XiaozhiService['callCurrent']> | undefined
  let expiry: ReturnType<typeof setTimeout> | undefined
  function clearCode() {
    clearTimeout(expiry)
    if (state.code) publish({ code: '', binding: 'unknown' })
  }
  function end(message = '') {
    const old = call
    call = undefined
    session?.abort()
    session = undefined
    old?.close()
    publish({ phase: 'idle', typed: false, armed: false, message })
  }
  signal.addEventListener(
    'abort',
    () => {
      listeners.clear()
      clearTimeout(expiry)
      end()
      state = Object.freeze({
        ...state,
        code: '',
        binding: 'unknown',
        userText: '',
        assistantText: '',
        history: Object.freeze([]),
        phase: 'idle',
        typed: false,
        message: '',
      })
    },
    { once: true },
  )
  const available = () => !signal.aborted && state.phase === 'idle' && state.binding !== 'checking'
  async function activate(action: typeof GET_CODE | typeof CHECK_BINDING) {
    if (!available()) return
    if (action === GET_CODE) clearCode()
    publish({ binding: 'checking', message: '正在查询设备…' })
    try {
      const reply = await core.ota.activation(action, signal)
      if (signal.aborted) return
      if (reply.state === 'code') {
        expiry = setTimeout(() => {
          if (state.code)
            publish({ code: '', binding: 'unknown', message: '激活码已隐藏，请按需重新获取。' })
        }, displayMs)
        publish({
          binding: 'code',
          code: reply.code,
          message: '请在小智官方控制台输入激活码，再检查绑定。',
        })
      } else if (reply.state === 'bound' || reply.state === 'not-required') {
        clearCode()
        publish({ binding: 'bound', message: '设备已就绪，可以开始通话。' })
      } else if (reply.state === 'pending') {
        publish({ binding: 'pending', message: '正在等待绑定，请在官方控制台完成操作。' })
      } else {
        clearCode()
        publish({ binding: 'failed', message: '暂时无法确认绑定，请稍后重新获取激活码。' })
      }
    } catch {
      publish({ binding: 'failed', message: '设备查询未完成，请检查网络。' })
    }
  }
  let typedMessage = ''
  function beginTurn() {
    const { userText, assistantText } = state
    const history =
      userText || assistantText
        ? Object.freeze([...state.history.slice(-18), Object.freeze({ userText, assistantText })])
        : state.history
    publish({ history, userText: typedMessage, assistantText: '' })
    typedMessage = ''
  }
  async function start(text?: string) {
    if (!available()) return false
    clearCode()
    typedMessage = text || ''
    let pcm: Int16Array | undefined
    const active = (session = new AbortController())
    const live = () => !signal.aborted && !active.signal.aborted
    publish({ phase: 'preparing', typed: !!text, message: '正在准备语音…' })
    try {
      const { vad, wake, echo, word } = core.readSettings()
      publish({ vad, wake, echo, word })
      const issue = await core.checkVoiceRoutes(active.signal)
      if (!live()) return false
      if (!issue.ok) {
        end(issue.message)
        return false
      }
      if (text) {
        const result = await core.typedAudio(text, active.signal)
        if (typeof result === 'string') {
          if (live()) end(result)
          return false
        }
        pcm = result
      } else
        await core.prepareVoice(active.signal, (message) => {
          if (live()) publish({ message })
        })
      if (!live()) return false
      core.observe((m) => {
        if (live())
          publish({ armed: m.wake === 'armed' || m.wake === 'checking', word: m.word || state.word })
      }, active.signal)
      if (!live()) return false
      call = core.callCurrent({
        reportNotice: (message) => {
          if (live()) publish({ message })
        },
        live,
        state: (phase) => {
          if (live()) publish({ phase, message: '' })
        },
        begin: () => {
          if (live()) beginTurn()
        },
        caption: (who, text) => {
          if (!live() || (state.typed && who === 'child')) return
          const key = who === 'child' ? 'userText' : 'assistantText'
          const before = state[key]
          publish({ [key]: (text.startsWith(before) ? text : before + text).slice(-4096) })
        },
        ended: (message, activation) => {
          if (live()) end(activation ? '请先打开「小智设备」完成设备绑定。' : message)
        },
      })
      await call.start(pcm ? 'text' : 'voice')
      if (!live()) return false
      if (pcm) {
        if (document.hidden || !(await call.sendPcm(pcm))) {
          if (live()) end('文字没有发出，请重试。')
          return false
        }
      }
      return true
    } catch (error) {
      if (live()) end(core.message(error) || '通话未能启动，请检查设备和麦克风。')
      return false
    } finally {
      pcm?.fill(0)
    }
  }

  return {
    signal,
    snapshot: () => state,
    subscribe(fn) {
      if (!signal.aborted) {
        fn(state)
        if (!signal.aborted) listeners.add(fn)
      }
      return () => {
        listeners.delete(fn)
      }
    },
    start: async () => {
      await start()
    },
    async send(text) {
      if (signal.aborted || document.hidden || !text.trim() || text.length > 120) return false
      if (state.typed && state.phase === 'ready' && call && session) {
        const link = call
        const active = session
        publish({ phase: 'preparing', message: '正在准备语音…' })
        try {
          const pcm = await core.typedAudio(text.trim(), active.signal)
          if (typeof pcm === 'string') {
            if (link === call) publish({ phase: 'ready', message: pcm })
            return false
          }
          try {
            if (link !== call || active.signal.aborted) return false
            typedMessage = text.trim()
            if (!document.hidden && (await link.sendPcm(pcm))) return true
            if (link === call) publish({ phase: 'ready', message: '文字未发出。' })
          } finally {
            pcm.fill(0)
          }
        } catch {
          if (link === call) end('未能发送消息。')
        }
        return false
      }
      return start(text.trim())
    },
    hangup() {
      if (session) end('通话已结束。')
    },
    clearHistory() {
      publish({ history: Object.freeze([]), userText: '', assistantText: '' })
    },
    wake() {
      if (state.phase === 'ready') call?.wakeNow()
    },
    interrupt() {
      if (state.phase === 'waiting' || state.phase === 'speaking') call?.interrupt()
    },
    getCode: () => activate(GET_CODE),
    verify: () => activate(CHECK_BINDING),
    configure(patch) {
      if (!available()) return
      try {
        const current = core.readSettings()
        const { vad = current.vad, wake = current.wake, echo = current.echo } = patch
        core.saveSettings({ ...current, vad, wake, echo })
        publish({ vad, wake, echo, message: '语音设置已保存。' })
      } catch (error) {
        publish({ message: core.message(error) || '无法保存语音设置。' })
      }
    },
  }
}
