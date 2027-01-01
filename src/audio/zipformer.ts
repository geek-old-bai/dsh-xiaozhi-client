// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

const folder = 'sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01-mobile'
export const zipArchive = {
  url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/' + folder + '.tar.bz2',
  folder,
  size: 15292881,
  expanded: 17418240,
  hash: 'b812a043aef628a6915f89cb9a94e55f8e87e89ff904b516f822d7e0a3e6de2b',
} as const
