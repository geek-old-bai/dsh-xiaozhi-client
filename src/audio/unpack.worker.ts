// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import Bzip2 from '@foxglove/wasm-bz2'
import { zipArchive } from './zipformer.ts'
import { catalog, officialZip } from './catalog.ts'
import { streamArchive, streamOffsets } from './stream-asr.ts'
import type { Weights, WeightKey } from './protocol.ts'

// Data offsets, after PAX/GNU long name and tar headers, of the four files
// in the pinned archive. The main thread verifies the archive and every slice.
const offsets: Partial<Record<WeightKey, number>> = {
  encoder: 4096,
  decoder: 3996672,
  joiner: 17338368,
  tokens: 17404416,
}
type Job = { kind: 'official' | 'stream'; data: Uint8Array<ArrayBuffer> }
const jobs = {
  official: {
    size: zipArchive.size,
    expanded: zipArchive.expanded,
    parts: officialZip.parts,
    offsets,
  },
  stream: {
    size: streamArchive.size,
    expanded: streamArchive.expanded,
    parts: catalog.stream.parts,
    offsets: streamOffsets as Partial<Record<WeightKey, number>>,
  },
}
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const job = jobs[data.kind]
    if (!job || data.data.byteLength !== job.size) throw Error()
    const bzip = await Bzip2.init()
    const tar = bzip.decompress(data.data, job.expanded)
    if (tar.byteLength !== job.expanded) throw Error()
    const files: Weights = {}
    for (const part of job.parts) {
      const start = job.offsets[part.key]
      if (start === undefined) throw Error()
      files[part.key] = tar.slice(start, start + part.size)
    }
    self.postMessage(files, { transfer: Object.values(files).map((p) => p!.buffer) })
  } catch {
    self.postMessage(null)
  }
}
