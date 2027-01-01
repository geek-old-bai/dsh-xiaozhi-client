// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { macLibraryDirectory, macLoadIssue } from '../src/audio/mac-sherpa.ts'

for (const arch of ['arm64', 'x64'])
  test(
    'macOS Sherpa ' +
      arch +
      ' resolves nested optional dependencies from the plugin, never the working directory',
    (t) => {
      const root = mkdtempSync(join(tmpdir(), 'xz-mac-'))
      t.after(() => rmSync(root, { recursive: true, force: true }))
      const pkg = join(root, 'node_modules', 'sherpa-onnx-node')
      const bin = join(pkg, 'node_modules', 'sherpa-onnx-darwin-' + arch)
      mkdirSync(bin, { recursive: true })
      writeFileSync(join(pkg, 'index.js'), '')
      writeFileSync(join(bin, 'sherpa-onnx.node'), '')
      assert.equal(macLibraryDirectory(arch, join(root, 'worker.js')), bin)
      assert.equal(macLibraryDirectory(arch === 'x64' ? 'arm64' : 'x64', join(root, 'worker.js')), undefined)
      assert.match(macLoadIssue(arch, undefined, false), new RegExp('darwin-' + arch))
      const bad = macLoadIssue(arch, new Error('incompatible architecture /Users/private'), true)
      assert.match(bad, /不匹配/)
      assert.doesNotMatch(bad, /private/)
      assert.match(macLoadIssue(arch, new Error('dlopen'), true), /动态库/)
    },
  )
