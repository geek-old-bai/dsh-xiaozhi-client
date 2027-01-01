// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { releaseSources } from './model-sources.ts'
import type { WeightKey } from './protocol.ts'
import type { AudioSettings } from './settings.ts'

export type ModelId = 'silero' | 'zipformer' | 'speaker' | 'stream'
export type Part = {
  key: WeightKey
  name: string
  size: number
  hash: string
  urls: readonly string[]
}
export type Source = '官方' | 'ModelScope' | 'gh-proxy.com'
export type Model = { id: ModelId; label: string; parts: readonly Part[] }
export type Progress = {
  id: ModelId
  source?: Source
  phase: 'checking' | 'downloading' | 'verifying' | 'ready'
  loaded: number
  size: number
}

// Only fixed HTTPS data files. No executable content, URLs or integrity
// metadata are accepted from user preferences or from remote manifests.
const kws =
  'https://modelscope.cn/models/pkufool/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01/resolve/f360c3af05b218887669bf03d69d63042a1cd4e6/'
function zip(key: Exclude<WeightKey, 'vad'>, size: number, hash: string): Part {
  const name = key === 'tokens' ? 'tokens.txt' : key + '-epoch-12-avg-2-chunk-16-left-64.int8.onnx'
  return { key, name, size, hash, urls: [kws + name] }
}
export const catalog: Record<ModelId, Model> = {
  silero: {
    id: 'silero',
    label: 'Silero VAD v6.3',
    parts: [
      {
        key: 'vad',
        name: 'silero-v63.onnx',
        size: 2204103,
        hash: 'f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31',
        urls: [
          'https://raw.githubusercontent.com/snakers4/silero-vad/63d4a2a7bfce8cd9bb39ed8fa0afcb5236d73e01/src/silero_vad/data/silero_vad.onnx',
          'https://modelscope.cn/models/42ailab/Silero-VAD-ONNX/resolve/3488fc0e2f9fcbe3148f31de1978e7c3a7c5fb6a/silero_vad.onnx',
        ],
      },
    ],
  },
  zipformer: {
    id: 'zipformer',
    label: '中文 Zipformer INT8',
    parts: [
      zip('encoder', 4807159, '017af32f2c0138f931d05fbc009ee864295e910aff304f77d2f563815fc834fb'),
      zip('decoder', 181025, 'fe53b8d6a07bc5373d1770649025a5a985c8fb3dab70323386a1b73aacba0546'),
      zip('joiner', 65208, '431de10b554f134ef8af320feea2db337e641290449a3d3f6cb6e5f5fd2c9c3d'),
      zip('tokens', 1627, '72316508d9119696145abc6f1f8cdc46287535c34e5ce7e595f845cb1499cf2e'),
    ],
  },
  speaker: {
    id: 'speaker',
    label: 'CAM++ 声纹 · 中文',
    parts: [
      {
        key: 'speaker',
        name: '3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx',
        size: 28281139,
        hash: 'e6af4d4c444f3dab01d991bb9b7d5af98eb979e329f6c8880a19d5553561ed25',
        urls: releaseSources(
          'speaker-recongition-models/3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx',
        ),
      },
    ],
  },
  stream: {
    id: 'stream',
    label: '流式 Zipformer · 中文 14M int8',
    parts: [
      {
        key: 'streamEncoder',
        name: 'encoder-epoch-99-avg-1.int8.onnx',
        size: 21621684,
        hash: '1c556ea57cec304e55ec4b72e52c1cc098bb01476ed7d90f3de939fe126487b1',
        urls: [],
      },
      {
        key: 'streamDecoder',
        name: 'decoder-epoch-99-avg-1.int8.onnx',
        size: 1888682,
        hash: '22f123bb8cba9b38974b3df18a3f45e7081f4985ebb2e075d9f21f618c468bbf',
        urls: [],
      },
      {
        key: 'streamJoiner',
        name: 'joiner-epoch-99-avg-1.int8.onnx',
        size: 1795562,
        hash: 'a7cf9d82757bdcf786059454495a9ca95e4bd7347f72473fc08d794475c36169',
        urls: [],
      },
      {
        key: 'streamTokens',
        name: 'tokens.txt',
        size: 48697,
        hash: '8b294db9045d6e5f94647f4c1eec1af4da143a75053c399611444b378ff966ac',
        urls: [],
      },
    ],
  },
}
/** Official mobile release, INT8 encoder & joiner with its original decoder.
 * Offsets refer only to this exact, hash-pinned release. No path from the tar
 * archive is ever interpreted, extracted to disk or executed. */
export const officialZip: Model = {
  id: 'zipformer',
  label: '中文 Zipformer INT8',
  parts: [
    {
      ...zip('encoder', 3990821, '4ded45b30961270f2a9a64bede4569b324c36d4f3a772c1b35bb70a244150675'),
      urls: [],
    },
    {
      key: 'decoder',
      name: 'decoder-epoch-12-avg-2-chunk-16-left-64.onnx',
      size: 675349,
      hash: 'fb581d6734511676e246e0dff2fea01b31b0913176cb3ca64576dbab0a177774',
      urls: [],
    },
    {
      ...zip('joiner', 65242, 'f79760052b87239e325f0567c752ad3130b30d92effb847d4307743c20c59a24'),
      urls: [],
    },
    { ...catalog.zipformer.parts[3], urls: [] },
  ],
}
export function variants(id: ModelId): Model[] {
  return id === 'zipformer' ? [officialZip, catalog.zipformer] : [catalog[id]]
}
export const modelSize = (model: Model) => model.parts.reduce((n, p) => n + p.size, 0)
export function selectedModels(
  settings: Pick<AudioSettings, 'wake' | 'vad' | 'voiceprint' | 'streaming'>,
): ModelId[] {
  const ids: ModelId[] = []
  // The wake detector has a local speech guard even if the open channel
  // uses legacy energy/WebRTC segmentation.
  if (settings.wake === 'sherpa') ids.push('silero', 'zipformer')
  else if (settings.vad === 'silero') ids.push('silero')
  // Owner-only voiceprint filtering needs the speaker embedding model.
  if (settings.voiceprint === 'owner') ids.push('speaker')
  // Live draft transcript (本机陪伴) needs the streaming Zipformer weights.
  if (settings.streaming) ids.push('stream')
  return ids
}
export function progressLabel(p: Progress) {
  const name = catalog[p.id].label + (p.source ? ' · ' + p.source : '')
  switch (p.phase) {
    case 'checking':
      return '正在检查 ' + name
    case 'downloading':
      return '正在下载 ' + name + ' · ' + Math.min(99, Math.floor((100 * p.loaded) / p.size)) + '%'
    case 'verifying':
      return '正在校验 ' + name
    case 'ready':
      return name + ' 已就绪'
  }
}
