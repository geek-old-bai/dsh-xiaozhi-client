// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { releaseSources } from './model-sources.ts'

const [url, mirror] = releaseSources('asr-models/sherpa-onnx-streaming-zipformer-zh-14M-2023-02-23.tar.bz2')

/** sherpa-onnx streaming Zipformer (Chinese, 14M, int8) from the pinned GitHub
 * release archive. Only the int8 weights are cached; the archive is checked
 * as a whole and each byte-range slice is checked by hash after unpacking. */
export const streamArchive = {
  url,
  mirror,
  size: 74004050,
  hash: '2cbd71b640d9c37d3784f29367333a4577b0398b62e9deeed418170b081cba8b',
  expanded: 81356800,
} as const

/** Byte offsets inside the uncompressed tar. */
export const streamOffsets = {
  streamTokens: 1024,
  streamEncoder: 52224,
  streamDecoder: 21674496,
  streamJoiner: 72443904,
} as const
