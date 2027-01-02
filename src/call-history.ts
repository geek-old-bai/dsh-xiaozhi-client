// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { isRecord } from './voice-contract.ts'

const messages = {
  covered: '已切换窗口，通话保留',
  visible: '已回到 DSH',
  minimized: '窗口最小化，已关麦',
  hidden: '窗口或页面已隐藏，已关麦',
  locked: '锁屏或桌面不可用，已关麦',
  suspended: '电脑休眠或会话中断，已关麦',
  unknown: '无法核实窗口状态，已关麦',
  session: '切换或关闭会话，已关麦',
  manual: '主动挂断',
  idle: '长时间未说话，已挂断',
  timeout: '本轮回复超时，已恢复待命',
  setup: '通话未能建立',
  audio: '语音采集中断',
  transport: '语音连接中断',
  socket: '小智语音通道中断，正在重连',
  bridge: '本机语音通信中断，正在重连',
  restored: '已恢复通话，未重发语音或任务',
  reconnectFailed: '未能恢复通话，已关麦',
  ended: '小智结束了通话',
  expired: '通话超时，已关麦',
  unloaded: '插件已卸载，已关麦',
} as const

export type CallReason = keyof typeof messages
type Entry = { at: number; reason: CallReason }
const key = 'dsh.xiaozhi.call-events.v1'
const limit = 12
function read(): Entry[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(rows))
      return rows.slice(-limit).flatMap((e: unknown) => {
        if (
          !isRecord(e) ||
          typeof e.reason !== 'string' ||
          !Object.hasOwn(messages, e.reason) ||
          typeof e.at !== 'number' ||
          !Number.isSafeInteger(e.at) ||
          e.at <= 0 ||
          e.at > 8.64e15
        )
          return []
        return [{ at: e.at, reason: e.reason as CallReason }]
      })
  } catch {}
  return []
}
/** No ids, free text, app names, paths, transcript or exception strings. */
export function recordCall(reason: CallReason) {
  if (!Object.hasOwn(messages, reason)) return
  try {
    localStorage.setItem(key, JSON.stringify([...read(), { at: Date.now(), reason }].slice(-limit)))
  } catch {}
}
export const callHistory = {
  recent: () =>
    read()
      .reverse()
      .map((e) => ({ at: e.at, detail: messages[e.reason] })),
  clear() {
    try {
      localStorage.removeItem(key)
    } catch {}
  },
}
