// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import {
  defaults,
  constraints,
  appliedAudio,
  AudioSetupError,
  type AppliedAudio,
  type AudioSettings,
} from './settings.ts'

import { playbackBus } from './playback.ts'
import type { Samples } from './protocol.ts'

declare const __XIAOZHI_WORKLET__: string

/** A short local acknowledgement. No speech service, playback stream or device packet. */
export function wakeChime(context: AudioContext) {
  if (context.state !== 'running') return false
  try {
    const t = context.currentTime
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.frequency.setValueAtTime(760, t)
    tone.frequency.exponentialRampToValueAtTime(1080, t + 0.064)
    volume.gain.setValueAtTime(0, t)
    volume.gain.linearRampToValueAtTime(0.085, t + 0.009)
    volume.gain.exponentialRampToValueAtTime(0.001, t + 0.077)
    volume.gain.linearRampToValueAtTime(0, t + 0.082)
    tone.connect(volume)
    volume.connect(context.destination)
    tone.onended = () => {
      tone.disconnect()
      volume.disconnect()
    }
    tone.start(t)
    tone.stop(t + 0.084)
    return true
  } catch {
    // Audio output can be unavailable even when capture is supported.
    return false
  }
}

/** A permission request is made only in response to the corresponding button. */
export async function capture(
  signal: AbortSignal,
  receive: (pcm: Int16Array<ArrayBuffer>, ref: Float32Array<ArrayBuffer>) => void,
  lost: () => void,
  settings: AudioSettings = { ...defaults },
  report?: (value: AppliedAudio) => void,
  desktop?: { readonly verified: boolean; invalidate(): void },
  acquired?: (pause: (mute: boolean) => void) => void,
) {
  signal.throwIfAborted()
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw Error('浏览器不支持本机录音')
  const context = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' })
  const playback = playbackBus(context, settings.duck)
  let stream: MediaStream | undefined
  let mic: MediaStreamAudioSourceNode | undefined
  let node: AudioWorkletNode | undefined
  const stop = () => {
    playback.close()
    node?.port.close()
    node?.disconnect()
    mic?.disconnect()
    stream?.getTracks().forEach((track) => track.stop())
    if (context.state !== 'closed') void context.close().catch(() => {})
    signal.removeEventListener('abort', stop)
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    await context.resume()
    signal.throwIfAborted()
    if (context.sampleRate !== 16000) throw Error('需要 16 kHz 采样率')
    const url = URL.createObjectURL(new Blob([__XIAOZHI_WORKLET__], { type: 'text/javascript' }))
    try {
      await context.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    signal.throwIfAborted()
    stream = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: constraints(settings),
    })
    signal.throwIfAborted()
    const track = stream.getAudioTracks()[0]
    if (!track || track.readyState !== 'live') throw new AudioSetupError('没有可用的麦克风音轨。')
    if (desktop && !desktop.verified) track.enabled = false
    const applied = appliedAudio(settings, track.getSettings?.() ?? {})
    track.addEventListener('ended', lost, { once: true, signal })
    mic = context.createMediaStreamSource(stream)
    node = new AudioWorkletNode(context, 'xiaozhi-frames', {
      numberOfInputs: 2,
      numberOfOutputs: 0,
      channelCount: 1,
    })
    let silentUntil = 0
    const pause = (mute: boolean) => {
      if (signal.aborted) return
      track.enabled = !mute
      silentUntil = Math.max(silentUntil, context.currentTime)
    }
    acquired?.(pause)
    let firstPacket: (() => void) | undefined
    node.port.onmessage = ({ data }: MessageEvent<Samples & { first: number }>) => {
      const { pcm, ref, first } = data
      if (signal.aborted || first / 16000 < silentUntil) {
        pcm.fill(0)
        ref.fill(0)
      } else if (context.currentTime - first / 16000 > 1.2) {
        pcm.fill(0)
        ref.fill(0)
        // A throttled renderer may deliver a backlog when restored. Drop it
        // and require a fresh desktop check before enabling this track again.
        if (desktop) {
          track.enabled = false
          silentUntil = context.currentTime
          desktop.invalidate()
        } else lost()
      } else {
        firstPacket?.()
        if (desktop && !desktop.verified) {
          pcm.fill(0)
          ref.fill(0)
          if (track.enabled) {
            track.enabled = false
            desktop.invalidate()
          }
          return
        }
        receive(pcm, ref)
      }
    }
    node.onprocessorerror = lost
    playback.bus.connect(node, 0, 1)
    mic.connect(node, 0, 0)
    // A live track may still be waiting for the hardware. Only advertise
    // readiness after the worklet delivers an actual 20 ms block (silence is OK).
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', cancelled)
        firstPacket = undefined
      }
      const cancelled = () => {
        cleanup()
        reject(signal.reason)
      }
      const timer = setTimeout(() => {
        cleanup()
        reject(new AudioSetupError('麦克风没有送来音频，请检查输入设备后重试。'))
      }, 5000)
      firstPacket = () => {
        cleanup()
        resolve()
      }
      signal.addEventListener('abort', cancelled, { once: true })
      if (signal.aborted) cancelled()
    })
    signal.throwIfAborted()
    report?.(applied)
    return {
      playback,
      pause,
      invalidate() {
        // Drop queued worklet messages and a partial pre-boundary frame too.
        silentUntil = Math.max(silentUntil, context.currentTime)
        playback.restore()
      },
      acknowledge() {
        if (signal.aborted || !wakeChime(context)) return
        silentUntil = context.currentTime + 0.125
      },
    }
  } catch (e) {
    stop()
    if (settings.echo === 'require' && e instanceof DOMException && e.name === 'OverconstrainedError')
      throw new AudioSetupError('此音轨无法强制开启回声消除，请改为「尽量开启」。')
    throw e
  }
}
