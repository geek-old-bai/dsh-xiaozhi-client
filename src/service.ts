// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { createUpdates } from './updates/client.ts'
import { taskReports } from './reports/client.ts'

import { retryPrompts } from './audio/voiceprint-feedback.ts'
import { announceStandby } from './audio/standby.ts'
import { current as currentLocale } from './locale/current.ts'
import { askCompanion, companionModels } from './companion/client.ts'
import { desktopWindow, type CallWindow } from './call-window.ts'
import { callHistory, type CallReason } from './call-history.ts'
import { DevicePort } from './device/port.ts'
import { OfficialCall, type CallEvents } from './device/live-call.ts'
import { Downlink, Uplink } from './audio/codec.ts'
import { typedAudio } from './audio/typed.ts'
import { invoke, toBase64, type BrowserEvent } from './native.ts'
import { voiceRevision, clientVersion } from './voice-contract.ts'
import { createOtaClient } from './ota-client.ts'
import { checkVoiceRoutes, speech } from './voice-client.ts'
import { capture } from './audio/input.ts'
import { openEngine, requiresEngine, type Inference, type LoadAudio } from './audio/engine.ts'
import { createModelManager } from './audio/models.ts'
import { progressLabel, type Progress } from './audio/catalog.ts'
import { createWebRtcVad } from './audio/webrtc.ts'
import { PhraseTemplate } from './audio/template.ts'
import {
  getOwnerVoiceprint,
  matchOwner,
  normalizeEmbedding,
  removeOwnerVoiceprint,
  saveOwnerVoiceprint,
  voiceprintMinimumSeconds,
} from './audio/voiceprint.ts'
import { createOwnerGate } from './audio/voiceprint-gate.ts'
import {
  VoiceGate,
  type VoiceSessionHooks,
  type WakeState,
  type WakeResponse,
  type WakeFeedback,
} from './audio/gate.ts'
import {
  AudioSetupError,
  defaults,
  readSettings,
  validSettings,
  writeSettings,
  type AppliedAudio,
  type AudioSettings,
} from './audio/settings.ts'

export type { AudioSettings, AppliedAudio, VoiceGate, WakeState }
export interface Monitor {
  active: boolean
  inputPaused?: boolean
  wake: WakeState
  wakeReply?: 'local' | 'waiting' | WakeResponse
  feedback?: WakeFeedback
  word: string
  applied?: AppliedAudio
  vad: AudioSettings['vad']
}
export type Preview = {
  settings: AudioSettings
  draft?: PhraseTemplate
  level: (value: number, speaking: boolean) => void
}

/** The only owner of microphone acquisition and the voice model lifecycle.
 * A consuming DSH plugin must supply its own abort signal for every use. */
export function createXiaozhiService(lifetime: AbortSignal, loadAudio?: LoadAudio, openPlugins?: () => void) {
  const template = new PhraseTemplate()
  const models = createModelManager(lifetime, loadAudio)
  const observers = new Set<(value: Monitor) => void>()
  let active: AbortController | undefined
  let activeSurface: CallWindow | undefined
  let status: Monitor = { active: false, wake: 'off', word: '', vad: defaults.vad }
  const publish = (changes: Partial<Monitor>) => {
    status = { ...status, ...changes }
    for (const fn of observers) fn({ ...status })
  }
  const read = () => {
    try {
      return readSettings(window.localStorage)
    } catch {
      throw new AudioSetupError('语音设置读取失败。请先打开语音设置并重新保存。')
    }
  }
  function claim(signal: AbortSignal) {
    lifetime.throwIfAborted()
    signal.throwIfAborted()
    if (active) throw new AudioSetupError('已有一个小智面板正在使用麦克风，请先停止收音。')
    const controller = (active = new AbortController())
    const scope = AbortSignal.any([signal, controller.signal, lifetime])
    scope.addEventListener(
      'abort',
      () => {
        if (active !== controller) return
        active = undefined
        activeSurface = undefined
        publish({
          active: false,
          inputPaused: false,
          wake: 'off',
          wakeReply: undefined,
          word: '',
          feedback: undefined,
        })
      },
      { once: true },
    )
    return { controller, scope }
  }
  lifetime.addEventListener(
    'abort',
    () => {
      active?.abort()
      template.clear()
      observers.clear()
    },
    { once: true },
  )

  async function openVoice(
    signal: AbortSignal,
    hooks: VoiceSessionHooks,
    mode?: Preview | 'dictation',
    surface?: CallWindow,
  ) {
    const preview = typeof mode === 'object' ? mode : undefined
    const selected = preview ? { ...preview.settings } : read()
    // A click authorizes one utterance. Keep the user's VAD/AEC, leave the saved wake policy alone.
    if (mode === 'dictation') selected.wake = 'off'
    // The 74 MB streaming model is opt-in and only used by the local companion
    // when it provides a draft consumer. Other microphone paths keep it off.
    const wantsStreaming =
      selected.streaming === true &&
      !preview &&
      mode !== 'dictation' &&
      (hooks.companionDraft === true || hooks.localOnly === true) &&
      selected.voiceprint !== 'owner' &&
      typeof hooks.partial === 'function'
    const settings: AudioSettings = { ...selected, streaming: wantsStreaming }
    if (!validSettings(settings)) throw new AudioSetupError('请检查语音参数和唤醒词。')
    const { controller, scope } = claim(signal)
    activeSurface = surface
    const hidden = () => (surface ? !surface.verified : document.hidden)
    // Owner-only voiceprint filter: only the enrolled speaker's complete
    // utterances may reach any consumer (ASR, cloud call, DSH submission).
    function lost(message?: string, reason?: CallReason) {
      if (scope.aborted) return
      controller.abort()
      hooks.lost(message, reason)
    }
    try {
      const filterOwner = settings.voiceprint === 'owner' && !preview
      const owner = filterOwner ? await getOwnerVoiceprint() : undefined
      scope.throwIfAborted()
      if (filterOwner && !owner)
        throw new AudioSetupError('已开启“仅发送已录入说话人”，但还没有录入声纹。请先在语音设置里录入。')
      const retries = retryPrompts()
      const modelPhrase = preview?.draft?.word === settings.word ? preview.draft : template
      if (settings.wake === 'template' && modelPhrase.word !== settings.word)
        throw new AudioSetupError('请在「语音设置」中先录入一次唤醒词。重启后需要重新录入。')
      if (settings.wake === 'windows') {
        const info = await speech({ op: 'info' }, scope)
        if (!info.recognition)
          throw new AudioSetupError('没有可用的 Windows 普通话识别引擎，请改用本机短语模板。')
      }
      scope.throwIfAborted()
      const model = settings.vad === 'webrtc' ? await createWebRtcVad(settings.mode) : undefined
      if (scope.aborted) {
        model?.close()
        scope.throwIfAborted()
      }
      let device: Awaited<ReturnType<typeof capture>> | undefined
      // The user may switch Spaces after granting capture but before the
      // worklet delivers its first block. The track must already obey mute.
      let pauseTrack: ((mute: boolean) => void) | undefined
      let engine: Inference | undefined
      const gateHooks: VoiceSessionHooks = {
        ...hooks,
        lost,
        blocked: () => hidden() || !!hooks.blocked?.(),
        invalidate: () => {
          engine?.reset()
          device?.invalidate()
          if (wantsStreaming) hooks.partial?.('')
          hooks.invalidate?.()
        },
        start: () => {
          retries.accepted()
          if (wantsStreaming) {
            engine?.draftStart()
            hooks.partial?.('')
          }
          if (status.wakeReply) publish({ wakeReply: undefined })
          hooks.start()
        },
        noise: () => {
          if (wantsStreaming) {
            engine?.draftReset()
            hooks.partial?.('')
          }
          hooks.noise()
        },
        utterance: (clip) => {
          if (wantsStreaming) {
            engine?.draftReset()
            hooks.partial?.('')
          }
          hooks.utterance(clip)
        },
        standby: (cancel) => {
          if (mode || !hooks.detect || !device || !gate.playback) return
          const valid = (): boolean =>
            gate.state === 'armed' &&
            !gate.engaged &&
            !gate.speaking &&
            !hidden() &&
            !hooks.blocked?.() &&
            !hooks.busy?.()
          void announceStandby(
            speech,
            gate.playback,
            AbortSignal.any([scope, cancel, AbortSignal.timeout(5500)]),
            valid,
            settings.localVoice,
            currentLocale(),
          )
        },
        wake: (state, detected) => {
          // A keyword is not a speaker match. Keep the local wake window
          // open for the next utterance without cancelling the current reply.
          if (filterOwner && gate.engaged && (state === 'open' || state === 'checking')) {
            publish({ wake: state, feedback: undefined, wakeReply: undefined })
            return
          }
          const official = !!(detected && !mode && settings.officialWake && hooks.detect)
          publish({
            wake: state,
            feedback: undefined,
            wakeReply: state === 'open' ? (official ? 'waiting' : 'local') : undefined,
          })
          hooks.wake?.(state, official)
          if (state !== 'open' || scope.aborted) return
          const progress = (reply: WakeResponse | 'local') => {
            if (
              scope.aborted ||
              gate.state !== 'open' ||
              gate.speaking ||
              hidden() ||
              hooks.blocked?.() ||
              hooks.busy?.()
            )
              return
            if (official) publish({ wakeReply: reply })
            if ((reply === 'fallback' || reply === 'local') && settings.wakeChime) device?.acknowledge()
          }
          if (!official || !hooks.detect?.(settings.word, progress)) progress('local')
        },
        feedback: (value) => {
          if (scope.aborted) return
          publish({ feedback: value })
          hooks.feedback?.(value)
        },
        filtered: (score, cause) => {
          if (scope.aborted || hidden() || hooks.blocked?.() || hooks.busy?.()) return
          hooks.filtered?.(score, cause)
          if (cause && hooks.retry) {
            const hint = retries.next(cause)
            if (hint) hooks.retry(hint)
          }
        },
      }
      // Hold every utterance hook until the speaker is confirmed as the owner.
      // A rejected utterance never reaches the consumer: no cloud upload, no
      // local ASR, no turn start, no barge-in, no DSH submission.
      const ownerGate =
        filterOwner && owner
          ? createOwnerGate(
              gateHooks,
              () => (engine ? (pcm) => engine!.embed(pcm) : undefined),
              owner,
              settings.voiceprintThreshold,
              () => scope.aborted,
              (): boolean => gate.engaged || status.wakeReply === 'playing' || status.wakeReply === 'waiting',
            )
          : undefined
      const sessionHooks: VoiceSessionHooks = ownerGate ? ownerGate.hooks : gateHooks
      const gate = new VoiceGate(
        settings,
        sessionHooks,
        async (clip, cancel) => {
          if (settings.wake === 'template') return modelPhrase.match(settings.word, clip)
          const data = toBase64(new Uint8Array(clip.buffer, clip.byteOffset, clip.byteLength))
          clip.fill(0)
          const result = await speech(
            { op: 'wake', data, word: settings.word },
            AbortSignal.any([cancel, scope]),
          )
          if (!result.ok || result.confidence === undefined) throw Error()
          return result.confidence
        },
        model,
      )
      scope.addEventListener(
        'abort',
        () => {
          ownerGate?.clear()
          gate.close()
        },
        { once: true },
      )
      surface?.bind(
        scope,
        (muted) => {
          pauseTrack?.(muted)
          publish({ inputPaused: muted })
          if (muted) {
            hooks.checkWindow?.()
            gate.suspendInput()
          } else device?.invalidate()
        },
        (reason) => lost('桌面会话已暂停或窗口已关闭，麦克风已关闭。', reason),
      )
      // Run before the composer reads the page state. Keep the connection
      // during verification, but never release captured frames on that basis.
      document.addEventListener(
        'visibilitychange',
        () => {
          surface?.change(document.hidden)
          if (document.hidden && (!pauseTrack || !surface?.retained))
            lost('窗口已隐藏，麦克风已关闭。', 'hidden')
        },
        { signal: scope, capture: true },
      )
      if (document.hidden) throw new AudioSetupError('请在可见的 DSH 窗口中开启麦克风。')
      window.addEventListener('pagehide', () => lost('页面已关闭，麦克风已关闭。', 'session'), {
        signal: scope,
      })
      if (requiresEngine(settings)) {
        const weights = await models.ensure(settings, scope, (p) => {
          hooks.modelProgress?.(p)
          hooks.preparing?.(progressLabel(p))
        })
        scope.throwIfAborted()
        hooks.preparing?.('正在启动本机语音引擎…')
        engine = await openEngine(
          scope,
          settings,
          loadAudio,
          weights,
          (frame, info) => {
            if (hidden() || !gate.accepts()) {
              frame.fill(0)
              return
            }
            device?.playback.update(info)
            gate.write(frame, info)
            if (wantsStreaming && info.partial !== undefined && gate.speaking && !scope.aborted)
              hooks.partial?.(info.partial)
          },
          lost,
          hooks.preserveBargeIn === true,
        )
        scope.throwIfAborted()
      }
      device = await capture(
        scope,
        (frame, ref) => {
          try {
            if (preview) {
              let sum = 0
              for (const v of frame) sum += v * v
              preview.level(Math.min(1, Math.sqrt(sum / frame.length) / 8192), gate.speaking)
            }
            if (hidden() || !gate.accepts()) {
              frame.fill(0)
              return
            }
            if (engine) engine.write(frame, ref, gate.state === 'armed')
            else gate.write(frame)
          } catch {
            if (frame.byteLength) frame.fill(0)
            lost('语音检测中断，麦克风已关闭。')
          }
        },
        () => lost(),
        settings,
        (applied) =>
          publish({
            active: true,
            applied,
            wake: gate.state,
            word: settings.word,
            vad: settings.vad,
            feedback: undefined,
          }),
        surface,
        (pause) => {
          pauseTrack = pause
        },
      )
      scope.throwIfAborted()
      if (surface) device.pause(!surface.verified)
      gate.playback = device.playback
      return gate
    } catch (error) {
      controller.abort()
      throw error
    }
  }

  /** Embed complete utterances with a speaker-only engine (no VAD/wake/AEC
   * weights needed). Used by enrolment and the voiceprint score test. */
  async function speakerEmbeddings(
    clips: Int16Array[],
    signal: AbortSignal,
    report?: (progress: Progress) => void,
  ): Promise<Float32Array[]> {
    lifetime.throwIfAborted()
    signal.throwIfAborted()
    if (active) throw new AudioSetupError('请先关闭麦克风再使用声纹。')
    const cfg: AudioSettings = {
      ...read(),
      vad: 'adaptive',
      wake: 'off',
      echo: 'off',
      duck: false,
      voiceprint: 'owner',
      streaming: false,
    }
    const weights = await models.ensure(cfg, signal, report)
    const child = new AbortController()
    const scope = AbortSignal.any([signal, child.signal, lifetime])
    try {
      const engine = await openEngine(
        scope,
        cfg,
        loadAudio,
        weights,
        () => {},
        () => {},
      )
      const embeddings: Float32Array[] = []
      for (const clip of clips) {
        scope.throwIfAborted()
        embeddings.push(normalizeEmbedding(await engine.embed(clip)))
      }
      return embeddings
    } finally {
      child.abort()
    }
  }

  // A button can bypass the wake phrase, never the selected speech detector.
  async function pushToTalk(signal: AbortSignal, receive: (frame: Int16Array) => void, lost: () => void) {
    await openVoice(
      signal,
      {
        lost,
        start() {},
        noise() {},
        maxFrames: 750,
        stream: receive,
        utterance(clip) {
          clip.fill(0)
        },
      },
      'dictation',
    )
  }
  return {
    callHistory,
    taskReports,
    updates: createUpdates(lifetime, openPlugins),
    version: clientVersion,
    revision: voiceRevision,
    models: models.controls,
    async prepareVoice(signal: AbortSignal, notice: (text: string) => void) {
      signal.throwIfAborted()
      if (active) throw new AudioSetupError('已有小智面板正在收音，请先关闭麦克风。')
      // Official calls do not consume draft transcripts; do not pre-download
      // the opt-in streaming archive for them.
      await models.ensure({ ...read(), streaming: false }, signal, (p) => notice(progressLabel(p)))
    },
    ota: createOtaClient(lifetime),
    createPort: (onEvent: (event: BrowserEvent) => void) => new DevicePort(onEvent),
    // Single-use official voice input for extensions. Never accept a caller's
    // own window identity, permission state or verification callback.
    createDesktopVoice() {
      const surface = read().cuaContinue ? desktopWindow() : undefined
      if (!surface) return
      let opened = false
      return {
        surface: Object.freeze({
          get retained() {
            return surface.retained
          },
          get verified() {
            return surface.verified
          },
          computer: surface.computer.bind(surface),
          warm: surface.warm.bind(surface),
        }),
        open: async (signal: AbortSignal, hooks: VoiceSessionHooks) => {
          if (opened || !read().cuaContinue) throw new AudioSetupError('请重新开始通话。')
          opened = true
          return openVoice(signal, hooks, undefined, surface)
        },
      }
    },
    callCurrent: (events: CallEvents, profile?: import('../types/ui.d.ts').ServerProfile) => {
      const surface = desktopWindow(read().cuaContinue)
      const call = new OfficialCall(
        (signal, hooks) => openVoice(signal, hooks, undefined, surface),
        events,
        surface,
        profile,
      )
      const stop = () => call.close('', false, 'unloaded')
      lifetime.addEventListener('abort', stop, { once: true })
      call.signal.addEventListener('abort', () => lifetime.removeEventListener('abort', stop), {
        once: true,
      })
      return call
    },
    Downlink,
    Uplink,
    typedAudio,
    invoke,
    async checkVoiceRoutes(signal: AbortSignal, options?: { desktopState?: boolean }) {
      // A second state read must not consume the active call's lock notification.
      if (!active || !options?.desktopState) return checkVoiceRoutes(signal, options)
      const result = await checkVoiceRoutes(signal)
      if (!result.ok || !activeSurface) return result
      return activeSurface.verified
        ? { ok: true, message: '当前通话已核实桌面状态。' }
        : { ok: false, message: '当前通话无法核实桌面，收音已暂停。请回到 DSH 主窗口，稍后重试。' }
    },
    companionModels,
    askCompanion,
    speech,
    openVoice: (signal: AbortSignal, hooks: VoiceSessionHooks, mode?: Preview | 'dictation') =>
      openVoice(signal, hooks, mode),
    pushToTalk,
    defaults: { ...defaults },
    readSettings: read,
    saveSettings(value: AudioSettings, draft?: PhraseTemplate) {
      lifetime.throwIfAborted()
      if (active) throw new AudioSetupError('请先结束麦克风测试。')
      const selected = draft?.word === value.word ? draft : template
      if (value.wake === 'template' && selected.word !== value.word)
        throw new AudioSetupError('请先录入与所填唤醒词对应的短语模板。')
      writeSettings(window.localStorage, value)
      if (value.wake === 'template') template.adopt(selected)
      else template.clear()
    },
    message(error: unknown) {
      return error instanceof AudioSetupError ? error.message : undefined
    },
    voiceprint: {
      owner: () => getOwnerVoiceprint(),
      remove: () => removeOwnerVoiceprint(),
      async enroll(
        name: string,
        clips: Int16Array[],
        signal: AbortSignal,
        report?: (progress: Progress) => void,
      ) {
        if (!clips.length) throw new AudioSetupError('请先说几段话再保存声纹。')
        try {
          for (const clip of clips) {
            if (clip.length < 16000 * voiceprintMinimumSeconds)
              throw new AudioSetupError('录音太短，请每段说 2 至 5 秒。')
          }
          const embeddings = await speakerEmbeddings(clips, signal, report)
          return await saveOwnerVoiceprint(name, embeddings)
        } finally {
          for (const clip of clips) clip.fill(0)
        }
      },
      /** Compare one clip with the enrolled owner without changing any state. */
      async score(clips: Int16Array[], signal: AbortSignal): Promise<number> {
        if (!clips.length) throw new AudioSetupError('请先说一句话再测试声纹。')
        const owner = await getOwnerVoiceprint()
        if (!owner) throw new AudioSetupError('还没有录入声纹，请先录入。')
        try {
          const [embedding] = await speakerEmbeddings(clips, signal)
          return matchOwner(embedding, owner, 0).score
        } finally {
          for (const clip of clips) clip.fill(0)
        }
      },
    },
    observe(fn: (value: Monitor) => void, signal: AbortSignal) {
      if (signal.aborted || lifetime.aborted) return
      observers.add(fn)
      signal.addEventListener('abort', () => observers.delete(fn), { once: true })
      fn({ ...status })
    },
    templateWord: () => template.word,
    forgetTemplate() {
      if (active) throw new AudioSetupError('请先关闭麦克风。')
      template.clear()
    },
    learn(value: AudioSettings, clip: Int16Array) {
      lifetime.throwIfAborted()
      if (!validSettings(value) || value.wake !== 'template')
        throw new AudioSetupError('请先选择本机短语模板并填写唤醒词。')
      const draft = new PhraseTemplate()
      draft.learn(value.word, clip)
      return draft
    },
  }
}
export type XiaozhiService = ReturnType<typeof createXiaozhiService>
