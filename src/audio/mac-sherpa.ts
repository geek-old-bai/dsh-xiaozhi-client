// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { createRequire } from 'node:module'
import { dirname, isAbsolute } from 'node:path'

// Resolve relative to the Sherpa entry, including pnpm’s isolated optional dependencies.
export function macLibraryDirectory(arch: string, entry = import.meta.url) {
  if (arch !== 'arm64' && arch !== 'x64') return
  try {
    const sherpa = createRequire(entry).resolve('sherpa-onnx-node')
    const binding = createRequire(sherpa).resolve('sherpa-onnx-darwin-' + arch + '/sherpa-onnx.node')
    const dir = dirname(binding)
    if (isAbsolute(dir) && !/[\r\n:]/.test(dir.replace(/^[A-Za-z]:/u, ''))) return dir
  } catch {}
  return undefined
}

// This runs inside the dedicated Node worker. A universal binary can select a
// different architecture than its parent. Never report raw dlopen paths to UI.
export function macLoadIssue(arch: string, error: unknown, available = !!macLibraryDirectory(arch)) {
  const message = error instanceof Error ? error.message : ''
  if (arch !== 'arm64' && arch !== 'x64') return 'Kokoro 不支持当前 macOS 运行架构。'
  if (!available) return '缺少 sherpa-onnx-darwin-' + arch + '，请保留可选依赖并重新安装客户端。'
  if (/incompatible architecture|wrong architecture|mach-o.*architecture/i.test(message))
    return 'Kokoro 原生库与 Node 架构不匹配（' + arch + '）。请使用对应架构的 DSH 和插件。'
  return 'Kokoro 无法加载 macOS 动态库（' + arch + '）。请检查 Sherpa 原生依赖。'
}
