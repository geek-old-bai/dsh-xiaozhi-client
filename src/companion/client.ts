// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { voicePost } from '../voice-client.ts'
import { companionPath, companionTag, deadline, usableReply, type Prompt } from './contract.ts'
import { validRoute } from './model.ts'

export async function companionModels(signal: AbortSignal) {
  const result = await voicePost(companionPath, companionTag, { op: 'models' }, signal, 10000)
  if (!result.ok || !Array.isArray(result.models)) throw Error('未能读取 DSH 模型')
  return {
    selected: validRoute(result.selected) ? result.selected : undefined,
    models: result.models.filter(validRoute),
  }
}
export async function askCompanion(input: Prompt, signal: AbortSignal) {
  const result = await voicePost(companionPath, companionTag, input, signal, deadline + 1000)
  if (result.ok && usableReply(result)) return { ok: true as const, answer: result }
  const message =
    result.error === 'missing'
      ? '请在 DSH 设置里选择默认模型，或指定一个陪伴模型。'
      : result.error === 'timeout'
        ? '这次等模型回答超时了，可以再问一遍。'
        : result.error === 'invalid'
          ? '这次没有收到能安全播放的回答，试试换个说法。'
          : '陪伴模型暂时不可用，请核对 DSH 模型设置。'
  return { ok: false as const, message }
}
