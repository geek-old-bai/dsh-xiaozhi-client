// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { unsupportedText } from '../device/port.ts'
import { serverProfile, validChat, validDeviceText } from '../voice-contract.ts'
import type { XiaozhiService } from '../service.ts'
import type { PanelContext, PanelState } from '../../types/ui.d.ts'
import { GET_CODE, CHECK_BINDING } from '../activation-contract.ts'

import { activationFlow, waitingMessage, retryMessage } from './activation-flow.ts'

import { selectedServer, serverKey } from '../server-selection.ts'
import { reportSettingsChanged, taskReports } from '../reports/client.ts'
import { watchCallPreferences } from '../call-preferences.ts'
import { canWait, waitForReport } from '../reports/standby.ts'

export function controller(core: XiaozhiService, signal: AbortSignal, shared = false): PanelContext {
  let notice = ''
  let settings = core.defaults
  try {
    settings = core.readSettings()
  } catch {
    notice = '请检查语音设置。'
  }
  let state: Readonly<PanelState> = Object.freeze({
    phase: 'idle',
    server: Object.freeze(selectedServer()),
    typed: false,
    taskRunning: false,
    unreadReports: 0,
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
  let standby: AbortController | undefined
  let resuming = false
  function stopWaiting() {
    standby?.abort()
    standby = undefined
    if (state.awaitingReport) publish({ awaitingReport: false, message: '' })
  }
  function wait(disconnected: Promise<void>) {
    if (!shared || signal.aborted || !canWait() || document.hidden || session) return
    const watch = (standby = new AbortController())
    const scope = AbortSignal.any([watch.signal, signal])
    const cancel = () => {
      if (standby !== watch) return
      stopWaiting()
      if (resuming) end()
    }
    const settings = () => {
      if (!canWait()) cancel()
    }
    scope.addEventListener('abort', taskReports.subscribe(settings), { once: true })
    watchCallPreferences(scope, settings)
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) cancel()
      },
      { signal: scope },
    )
    publish({ awaitingReport: true, message: '等待新回执，麦克风已关闭。' })
    void waitForReport(state.server, scope, disconnected, async (key) => {
      if (scope.aborted || !available() || document.hidden) return
      await start(false, key)
    }).finally(() => {
      if (standby === watch) stopWaiting()
    })
  }
  let call: ReturnType<XiaozhiService['callCurrent']> | undefined
  function clearCode() {
    activation.stop()
    if (state.code || state.binding === 'checking') publish({ code: '', binding: 'unknown', message: '' })
  }
  function end(message = '') {
    stopWaiting()
    resuming = false
    const old = call
    call = undefined
    session?.abort()
    session = undefined
    old?.close()
    publish({
      phase: 'idle',
      typed: false,
      inputPaused: false,
      inputDelayed: false,
      armed: false,
      taskRunning: false,
      unreadReports: 0,
      localReading: false,
      message,
    })
  }
  signal.addEventListener(
    'abort',
    () => {
      listeners.clear()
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
        taskRunning: false,
        unreadReports: 0,
        message: '',
      })
    },
    { once: true },
  )
  const available = () => !signal.aborted && state.phase === 'idle' && state.binding !== 'checking'
  const activation = activationFlow(core.ota, signal, {
    live: () => !signal.aborted && state.phase === 'idle',
    start(action, automatic) {
      if (!automatic)
        publish({
          binding: 'checking',
          message: '正在查询设备…',
          ...(action === GET_CODE ? { code: '' } : {}),
        })
    },
    result(reply, waiting) {
      if (reply.state === 'code') {
        publish({ binding: 'code', code: reply.code, message: waitingMessage })
      } else if (reply.state === 'bound' || reply.state === 'not-required') {
        publish({ code: '', binding: 'bound', message: '设备已就绪，可以开始通话。' })
      } else if (reply.state === 'refresh-needed') {
        publish({ code: '', binding: 'bound', message: '已确认绑定，配置待更新' })
      } else if (reply.state === 'pending' || waiting) {
        publish({
          binding: 'pending',
          message:
            reply.state === 'failed'
              ? retryMessage
              : waiting
                ? waitingMessage
                : '正在等待绑定，请在官方控制台完成操作。',
        })
      } else {
        publish({ code: '', binding: 'failed', message: '暂时无法确认绑定，请稍后重新获取激活码。' })
      }
    },
    expired() {
      publish({ code: '', binding: 'unknown', message: '激活码已隐藏，请按需重新获取。' })
    },
  })
  function beginTurn() {
    const { userText, assistantText } = state
    const history =
      userText || assistantText
        ? Object.freeze([...state.history.slice(-18), Object.freeze({ userText, assistantText })])
        : state.history
    publish({ history, userText: '', assistantText: '' })
  }
  async function start(typed = false, inbox?: string) {
    if (!available()) return false
    if (!inbox) stopWaiting()
    resuming = !!inbox
    let connected = false
    clearCode()
    const active = (session = new AbortController())
    const live = () => !signal.aborted && !active.signal.aborted
    publish({
      phase: 'preparing',
      awaitingReport: false,
      typed,
      message: typed ? '正在连接' : '正在准备语音…',
    })
    try {
      const { vad, wake, echo, word } = core.readSettings()
      publish({ vad, wake, echo, word })
      const issue = await core.checkVoiceRoutes(active.signal)
      if (!live()) return false
      if (!issue.ok) {
        end(issue.message)
        return false
      }
      if (!typed) {
        await core.prepareVoice(active.signal, (message) => {
          if (live()) publish({ message })
        })
        if (!live()) return false
        let delay: ReturnType<typeof setTimeout> | undefined
        active.signal.addEventListener('abort', () => clearTimeout(delay), { once: true })
        core.observe((m) => {
          if (!live()) return
          const paused = !!m.inputPaused
          if (paused && !state.inputPaused) {
            delay = setTimeout(() => {
              if (live() && state.inputPaused) publish({ inputDelayed: true })
            }, 4000)
          } else if (!paused) clearTimeout(delay)
          publish({
            armed: m.wake === 'armed' || m.wake === 'checking',
            word: m.word || state.word,
            inputPaused: paused,
            inputDelayed: paused && !!state.inputDelayed,
          })
        }, active.signal)
        if (!live()) return false
      }
      const current = (call = core.callCurrent(
        {
          localReading: (localReading) => {
            if (live()) publish({ localReading })
          },
          unreadReports: (unreadReports) => {
            if (live()) publish({ unreadReports })
          },
          taskChanged: (taskRunning) => {
            if (live()) publish({ taskRunning })
          },
          reportNotice: (message) => {
            if (live()) publish({ message })
          },
          live,
          state: (phase) => {
            if (live() && phase === 'ready') {
              connected = true
              resuming = false
            }
            if (live()) publish({ phase, message: '' })
          },
          begin: () => {
            if (live()) beginTurn()
          },
          caption: (who, text) => {
            if (!live()) return
            const key = who === 'child' ? 'userText' : 'assistantText'
            const before = state[key]
            publish({ [key]: (text.startsWith(before) ? text : before + text).slice(-4096) })
          },
          ended: (message, activation, reason) => {
            if (!live()) return
            const disconnected = call?.disconnected
            end(activation ? '请先打开「小智设备」完成设备绑定。' : message)
            if (
              !activation &&
              connected &&
              !typed &&
              disconnected &&
              (reason === 'idle' || reason === 'transport' || reason === 'reconnectFailed')
            )
              wait(disconnected)
          },
        },
        state.server,
      ))
      await current.start(typed ? 'text' : 'voice', inbox)
      if (!live()) return false
      return true
    } catch (error) {
      if (live()) end(core.message(error) || '通话未能启动，请检查设备和麦克风。')
      return false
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
    selectServer(value) {
      const server = serverProfile(value)
      if (!server || !available()) return false
      if (JSON.stringify(state.server) === JSON.stringify(server)) return true
      stopWaiting()
      try {
        localStorage.setItem(serverKey, JSON.stringify(server))
        if (server.kind === 'selfHosted') localStorage.setItem(serverKey + '.ota', server.ota)
      } catch {
        return false
      }
      clearCode()
      publish({
        server: Object.freeze(server),
        message: '',
        userText: '',
        assistantText: '',
        history: Object.freeze([]),
      })
      reportSettingsChanged()
      return true
    },
    start: async () => {
      if (state.typed && state.phase === 'ready') {
        const previous = call
        end()
        await previous?.disconnected
      }
      await start()
    },
    async send(text) {
      if (signal.aborted || document.hidden || !validDeviceText(text)) return false
      if (state.server.kind === 'official') {
        publish({ message: unsupportedText })
        return false
      }
      if (!validChat(text)) {
        publish({ message: '请勿使用保留的设备呼叫前缀。' })
        return false
      }
      if (state.phase === 'idle' && !(await start(true))) return false
      if (state.phase !== 'ready' || !call) return false
      return call.sendText(text)
    },
    hangup() {
      if (session || standby) end('通话已结束。')
    },
    clearHistory() {
      publish({ history: Object.freeze([]), userText: '', assistantText: '' })
    },
    wake() {
      if (state.phase === 'ready') call?.wakeNow()
    },
    interrupt() {
      if (state.localReading || state.phase === 'waiting' || state.phase === 'speaking') call?.interrupt()
    },
    getCode: () => activation.run(GET_CODE),
    verify: () => activation.run(CHECK_BINDING),
    cancelBinding: clearCode,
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
