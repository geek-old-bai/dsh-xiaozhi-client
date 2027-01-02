// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { validCompanionModel, type CompanionModel } from '../companion/model.ts'
import { isRecord, validWakeWord, validAsr, type CompanionAsr } from '../voice-contract.ts'

export type AudioSettings = {
  vad: 'silero' | 'adaptive' | 'webrtc'
  profile: 'strict' | 'balanced' | 'fast'
  duck: boolean
  cuaContinue: boolean
  /** Sherpa trigger threshold in hundredths. Separate from Windows confidence. */
  kwsThreshold: number
  /** WebRTC VAD aggressiveness, 0 (most permissive) to 3 (most selective). */
  mode: 0 | 1 | 2 | 3
  sensitivity: number
  onsetMs: number
  /** Zero means use the recognizer's own end point. */
  endMs: number
  echo: 'aec3' | 'prefer' | 'require' | 'off'
  noiseSuppression: boolean
  autoGainControl: boolean
  wake: 'sherpa' | 'off' | 'windows' | 'template'
  connectChime: boolean
  wakeChime: boolean
  standbyReply: boolean
  officialWake: boolean
  word: string
  threshold: number
  awakeSeconds: number
  /** 'owner' keeps only utterances whose voiceprint matches the enrolled owner. */
  voiceprint: 'off' | 'owner'
  voiceprintThreshold: number
  /** Streaming Zipformer draft transcript for the local companion. */
  streaming: boolean
  localAsr: CompanionAsr
  companionModel: CompanionModel
  /** Local fallback narrator when DSH cloud routing is not active. */
  localVoice: 'system' | 'kokoro'
}

export const defaults: Readonly<AudioSettings> = Object.freeze({
  vad: 'silero',
  profile: 'strict',
  duck: true,
  cuaContinue: true,
  kwsThreshold: 35,
  mode: 2,
  sensitivity: 50,
  onsetMs: 100,
  endMs: 0,
  echo: 'aec3',
  noiseSuppression: true,
  autoGainControl: true,
  wake: 'sherpa',
  connectChime: true,
  wakeChime: true,
  standbyReply: true,
  officialWake: true,
  word: '你好小智',
  threshold: 82,
  awakeSeconds: 20,
  voiceprint: 'off',
  voiceprintThreshold: 0.5,
  streaming: false,
  localVoice: 'system',
  localAsr: 'auto',
  companionModel: 'default',
})

export class AudioSetupError extends Error {}
const previousKey = 'dsh-xiaozhi-client.audio.v1'
export const storageKey = 'dsh-xiaozhi-client.audio.v2'
const inRange = (n: unknown, min: number, max: number, step = 1) =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max && n % step === 0

/** No executable model paths, remote URLs, recorded samples or device identifiers. */
export function validSettings(value: unknown): value is AudioSettings {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== Object.keys(defaults).length ||
    !Object.keys(defaults).every((key) => Object.hasOwn(value, key))
  )
    return false
  const a = value
  return (
    (a.vad === 'silero' || a.vad === 'adaptive' || a.vad === 'webrtc') &&
    (a.profile === 'strict' || a.profile === 'balanced' || a.profile === 'fast') &&
    typeof a.duck === 'boolean' &&
    typeof a.cuaContinue === 'boolean' &&
    inRange(a.kwsThreshold, 15, 85) &&
    inRange(a.mode, 0, 3) &&
    inRange(a.sensitivity, 0, 100) &&
    inRange(a.onsetMs, 60, 240, 20) &&
    (a.endMs === 0 || inRange(a.endMs, 200, 1200, 20)) &&
    (a.echo === 'aec3' || a.echo === 'prefer' || a.echo === 'require' || a.echo === 'off') &&
    typeof a.noiseSuppression === 'boolean' &&
    typeof a.autoGainControl === 'boolean' &&
    (a.wake === 'sherpa' || a.wake === 'off' || a.wake === 'windows' || a.wake === 'template') &&
    typeof a.connectChime === 'boolean' &&
    typeof a.wakeChime === 'boolean' &&
    typeof a.standbyReply === 'boolean' &&
    typeof a.officialWake === 'boolean' &&
    validWakeWord(a.word) &&
    inRange(a.threshold, 60, 98) &&
    inRange(a.awakeSeconds, 5, 60) &&
    (a.voiceprint === 'off' || a.voiceprint === 'owner') &&
    typeof a.voiceprintThreshold === 'number' &&
    a.voiceprintThreshold >= 0.3 &&
    a.voiceprintThreshold <= 0.95 &&
    typeof a.streaming === 'boolean' &&
    validAsr(a.localAsr) &&
    validCompanionModel(a.companionModel) &&
    (a.localVoice === 'system' || a.localVoice === 'kokoro')
  )
}

export type PreferenceStore = Pick<Storage, 'getItem' | 'setItem'>
export function readSettings(store: Pick<PreferenceStore, 'getItem'>) {
  try {
    const saved = store.getItem(storageKey)
    const raw = saved ?? store.getItem(previousKey)
    if (raw === null) return { ...defaults }
    if (raw.length < 2048) {
      const data: unknown = JSON.parse(raw)
      // A v1 record did not distinguish the old default from an explicit 0.50.
      // New saves (including an explicit 0.50) always take precedence.
      if (saved === null && isRecord(data) && data.kwsThreshold === 50)
        data.kwsThreshold = defaults.kwsThreshold
      if (validSettings(data)) return data
      if (isRecord(data)) {
        const before = {
          cuaContinue: defaults.cuaContinue,
          connectChime: defaults.connectChime,
          wakeChime: true,
          standbyReply: data.wakeChime !== false,
          officialWake: defaults.officialWake,
          voiceprint: defaults.voiceprint,
          voiceprintThreshold: defaults.voiceprintThreshold,
          streaming: defaults.streaming,
          localVoice: defaults.localVoice,
          localAsr: defaults.localAsr,
          companionModel: defaults.companionModel,
          ...data,
        }
        if (validSettings(before)) return before
        // An incomplete new record can't masquerade as a previous version.
        if (['profile', 'duck', 'kwsThreshold'].every((key) => !Object.hasOwn(data, key))) {
          const previous = { ...before, profile: 'strict', duck: true, kwsThreshold: defaults.kwsThreshold }
          if (
            validSettings(previous) &&
            previous.vad !== 'silero' &&
            previous.echo !== 'aec3' &&
            previous.wake !== 'sherpa'
          ) {
            return migrateAudio(previous)
          }
        }
      }
    }
  } catch {}
  // Silently turning off wake on a malformed configuration could open a cloud microphone.
  throw new AudioSetupError('无法读取语音设置。请打开「语音设置」核对并保存后再开麦。')
}

/** Upgrade the old preset once in memory. Keep an explicit no-wake, template, WebRTC or strict device setting. */
function migrateAudio(value: AudioSettings): AudioSettings {
  return {
    ...value,
    vad: value.vad === 'adaptive' ? 'silero' : value.vad,
    wake: value.wake === 'windows' ? 'sherpa' : value.wake,
    echo: value.echo === 'prefer' ? 'aec3' : value.echo,
  }
}

export function writeSettings(store: PreferenceStore, value: AudioSettings) {
  if (!validSettings(value)) throw new AudioSetupError('请核对语音参数，唤醒词需要 3 到 8 个汉字。')
  try {
    store.setItem(storageKey, JSON.stringify(value))
  } catch {
    throw new AudioSetupError('无法在此 DSH 窗口保存设置。请检查本地存储权限。')
  }
}

export type AppliedAudio = {
  referenceEcho?: boolean
  echoCancellation?: boolean | string
  noiseSuppression?: boolean
  autoGainControl?: boolean
}
export function constraints(settings: AudioSettings): MediaTrackConstraints {
  return {
    channelCount: 1,
    echoCancellation: settings.echo === 'require' ? { exact: true } : settings.echo === 'prefer',
    noiseSuppression: settings.noiseSuppression,
    autoGainControl: settings.autoGainControl,
  }
}
export function appliedAudio(settings: AudioSettings, actual: MediaTrackSettings): AppliedAudio {
  const { echoCancellation, noiseSuppression, autoGainControl } = actual
  // Only full cancellation covers locally decoded Xiaozhi playback.
  // 'remote-only' is restricted to remote WebRTC media, not our output.
  const echo: unknown = echoCancellation
  if (settings.echo === 'require' && echo !== true && echo !== 'all') {
    throw new AudioSetupError('音轨未确认回声消除，已关闭麦克风。可改为「尽量开启」。')
  }
  return {
    echoCancellation,
    noiseSuppression,
    autoGainControl,
    ...(settings.echo === 'aec3' ? { referenceEcho: true } : {}),
  }
}
