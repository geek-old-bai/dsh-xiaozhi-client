// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { isCallDesktop, WINDOW_PATH, WINDOW_TAG, windowState } from './window-contract.ts'
import { localOrigin } from './origin.ts'
import {
  DEVICE_PATH,
  DEVICE_TAG,
  isRecord,
  plainAudio,
  SPEECH_PATH,
  SPEECH_TAG,
  voiceRevision,
  clientVersion,
  MODEL_PATH,
  MODEL_PROBE_TAG,
  type SpeechRequest,
  type SpeechResult,
  type KokoroStatus,
} from './voice-contract.ts'

function kokoroStatus(value: unknown): KokoroStatus | undefined {
  if (!isRecord(value)) return
  const phases = ['idle', 'downloading', 'extracting', 'verifying', 'done', 'error']
  if (
    typeof value.installed !== 'boolean' ||
    typeof value.installing !== 'boolean' ||
    typeof value.phase !== 'string' ||
    !phases.includes(value.phase) ||
    typeof value.loaded !== 'number' ||
    !Number.isFinite(value.loaded) ||
    value.loaded < 0 ||
    typeof value.size !== 'number' ||
    !Number.isFinite(value.size) ||
    value.size < 0 ||
    (value.error !== undefined && (typeof value.error !== 'string' || value.error.length > 200))
  )
    return
  return {
    installed: value.installed,
    installing: value.installing,
    phase: value.phase as KokoroStatus['phase'],
    source: value.source === '官方' || value.source === 'gh-proxy.com' ? value.source : undefined,
    loaded: value.loaded,
    size: value.size,
    ...(typeof value.error === 'string' ? { error: value.error } : {}),
  }
}

type Fault = 'context' | 'response' | 'timeout' | 'transport' | 'cancelled' | number
const restart = '请保存工作，完全退出 DSH 后重新打开。'

export class VoiceRequestError extends Error {
  readonly fault: Fault
  constructor(path: string, fault: Fault, op?: unknown) {
    const name =
      path === SPEECH_PATH
        ? '离线语音'
        : path === MODEL_PATH
          ? '模型下载'
          : path === WINDOW_PATH
            ? '通话窗口'
            : '设备通话'
    const message = () => {
      if (fault === 'context') return '请在本机 DSH 主窗口打开小智客户端。'
      if (fault === 'cancelled') return '已取消语音连接。'
      if (fault === 'timeout' || fault === 408 || fault === 504)
        return '等待 DSH 的' + name + '接口超时，请稍后重试。'
      if (fault === 'transport') return '无法联系本机 DSH 的' + name + '接口。' + restart
      if (fault === 'response') return 'DSH 的' + name + '接口返回了无法识别的内容。' + restart
      const http = '（HTTP ' + fault + '）'
      if (fault === 404 || fault === 405) return 'DSH 尚未加载' + name + '接口' + http + '。' + restart
      if (fault === 401 || fault === 403)
        return '当前 DSH 会话无权使用' + name + '接口' + http + '。请在本机 DSH 主窗口重新打开小智客户端。'
      if (fault === 400 && path === DEVICE_PATH) {
        if (op === 'probe')
          return 'DSH 本机设备通话自检未通过（HTTP 400 · probe）。请确认只启用了一份小智客户端，且已从源码构建。'
        if (op === 'connect')
          return 'DSH 本机拒绝了小智连接请求（HTTP 400 · connect）。请重新构建小智客户端并重载插件。'
        if (op === 'next') return 'DSH 本机读取通话消息失败（HTTP 400 · next）。请重新连接。'
      }
      if (fault === 400 || fault === 415)
        return 'DSH 本机' + name + '接口拒绝了请求' + http + '。请在「小智设备 → 本机测试」运行自检。'
      if (fault === 429) return '本机语音请求过于频繁，请稍后再试。'
      return 'DSH 的' + name + '接口暂时不可用' + http + '。请打开「小智设备 → 本机测试」运行自检。'
    }
    super(message())
    this.fault = fault
    this.name = 'VoiceRequestError'
  }
}

/** Never render an HTTP response body, URL, credentials or raw browser exception. */
export function voiceMessage(error: unknown) {
  return error instanceof VoiceRequestError
    ? error.message
    : '小智面板初始化失败，请重新打开「小智客户端」。'
}

/** No browser-to-cloud URL. DSH authenticates the app frame on Web and Desktop. */
export async function voicePost(
  path: string,
  tag: string,
  request: object,
  signal?: AbortSignal,
  timeout = 24000,
  keepalive = false,
) {
  if (window !== window.top || !localOrigin(new URL(location.href)))
    throw new VoiceRequestError(path, 'context')
  const deadline = AbortSignal.timeout(timeout)
  let reading = false
  try {
    const response = await fetch('.' + path, {
      method: 'POST',
      credentials: 'same-origin',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
      keepalive,
      headers: { 'content-type': 'application/json', 'x-xiaozhi-voice': tag },
      body: JSON.stringify(request),
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    })
    if (!response.ok)
      throw new VoiceRequestError(path, response.status, 'op' in request ? request.op : undefined)
    reading = true
    const data: unknown = await response.json()
    if (!isRecord(data) || typeof data.ok !== 'boolean') throw new VoiceRequestError(path, 'response')
    return data
  } catch (error) {
    if (error instanceof VoiceRequestError) throw error
    throw new VoiceRequestError(
      path,
      signal?.aborted ? 'cancelled' : deadline.aborted ? 'timeout' : reading ? 'response' : 'transport',
    )
  }
}

// A route probe never starts the native monitor. Only an explicit, idle
// desktop self-test may sample it. A live call owns its lock notifications.
async function checkDesktopState(signal: AbortSignal) {
  try {
    const result = await voicePost(WINDOW_PATH, WINDOW_TAG, { op: 'state' }, signal, 10800)
    if (!result.ok)
      return 'DSH 宿主未能启动桌面检测。请保存工作，完全退出 DSH 后重新打开并运行自检。'
    if (!windowState(result.state) || result.state === 'unknown')
      return '系统未返回可验证的桌面状态。请解锁电脑，在 DSH 主窗口重新自检。'
    if (result.state === 'locked' || result.state === 'suspended')
      return '桌面已锁定或刚从休眠恢复。请解锁并回到 DSH 重新自检。'
    if (result.state === 'hidden' || result.state === 'minimized')
      return 'DSH 窗口已隐藏或最小化。请恢复窗口后重新自检。'
    return undefined
  } catch (error) {
    return voiceMessage(error)
  }
}

export async function checkVoiceRoutes(signal: AbortSignal, options?: { desktopState?: boolean }) {
  const probe = async (path: string, tag: string) => {
    try {
      const reply = await voicePost(path, tag, { op: 'probe' }, signal, 4500)
      if (!reply.ok || reply.channel !== tag) throw new VoiceRequestError(path, 'response')
      if (reply.revision !== voiceRevision) return '面板与 DSH 的语音接口不兼容。' + restart
      if (reply.version !== clientVersion) return '宿主仍在运行其他版本的小智插件。' + restart
      return undefined
    } catch (error) {
      return voiceMessage(error)
    }
  }
  const desktop = isCallDesktop()
  const [device, offline, model, windowRoute] = await Promise.all([
    probe(DEVICE_PATH, DEVICE_TAG),
    probe(SPEECH_PATH, SPEECH_TAG),
    probe(MODEL_PATH, MODEL_PROBE_TAG),
    desktop ? probe(WINDOW_PATH, WINDOW_TAG) : undefined,
  ])
  const issue = model ?? device ?? offline ?? windowRoute
  if (issue) return { ok: false, message: issue }
  const sample = desktop && options?.desktopState === true
  if (sample) {
    const failure = await checkDesktopState(signal)
    if (failure) return { ok: false, message: failure }
  }
  return {
    ok: true,
    message:
      '设备通话与离线语音接口均已加载，模型下载通道可用。' +
        (sample ? '已核实桌面状态。' : desktop ? '通话窗口接口已加载。' : '') +
        '自检未访问模型站点。',
  }
}

export async function speech(call: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult> {
  try {
    const reply = await voicePost(
      SPEECH_PATH,
      SPEECH_TAG,
      call,
      signal,
      call.op === 'speak-dsh' || (call.op === 'speak' && call.engine === 'kokoro') ? 90000 : 28000,
    )
    if (!reply.ok)
      return call.op === 'speak' && typeof reply.message === 'string' && reply.message.length <= 120
        ? { ok: false, message: reply.message }
        : { ok: false }
    switch (call.op) {
      case 'wake':
        return typeof reply.confidence === 'number' && reply.confidence >= 0 && reply.confidence <= 1
          ? { ok: true, confidence: reply.confidence }
          : { ok: false }
      case 'companion-info':
      case 'transcribe': {
        if (reply.asr !== 'windows' && reply.asr !== 'sensevoice') return { ok: false }
        if (call.op === 'companion-info') return { ok: true, asr: reply.asr }
        return typeof reply.text === 'string' && reply.text.length <= 480
          ? { ok: true, asr: reply.asr, text: reply.text }
          : { ok: false }
      }
      case 'info':
        return {
          ok: true,
          speech: reply.speech === true,
          recognition: reply.recognition === true,
          english: reply.english === true,
          ...(reply.commands === true ? { commands: true } : {}),
        }
      case 'tts-info':
        return { ok: true, dshSpeak: reply.dshSpeak === true }
      case 'kokoro-info':
      case 'kokoro-download': {
        const status = kokoroStatus(reply.kokoro)
        return status ? { ok: true, kokoro: status } : { ok: false }
      }
      case 'speak-dsh':
        return plainAudio(reply.data, 8_000_000) && reply.data.startsWith('UklGR')
          ? { ok: true, data: reply.data }
          : {
              ok: false,
              message:
                typeof reply.message === 'string' && reply.message.length <= 120
                  ? reply.message
                  : 'DSH 云端朗读尚未就绪。',
            }
      case 'recognize':
      case 'command':
      case 'dictate':
        return typeof reply.text === 'string' && reply.text.length <= (call.op === 'dictate' ? 480 : 80)
          ? { ok: true, text: reply.text }
          : { ok: false }
      case 'speak':
        return plainAudio(reply.data, 8_000_000) && reply.data.startsWith('UklGR')
          ? { ok: true, data: reply.data }
          : {
              ok: false,
              ...(typeof reply.message === 'string' && reply.message.length <= 120
                ? { message: reply.message }
                : {}),
            }
    }
  } catch (error) {
    return { ok: false, message: voiceMessage(error) }
  }
}
