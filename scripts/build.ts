// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildAcoustics, clientBanner } from './voice-build.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
mkdirSync('dist', { recursive: true })
const options = {
  bundle: true,
  charset: 'utf8' as const,
  legalComments: 'inline' as const,
  banner: { js: clientBanner },
}
await build({
  ...options,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  packages: 'external',
  entryPoints: ['src/index.ts', 'src/audio/native-inference.ts'],
  outdir: 'dist',
  entryNames: '[name]',
})
for (const file of ['windows-speech.ps1', 'windows-call-state.ps1'])
  copyFileSync('src/' + file, 'dist/' + file)
copyFileSync(new URL(import.meta.resolve('@echogarden/fvad-wasm/LICENSE')), 'dist/LICENSE-WebRTC.txt')
const browser = { ...options, platform: 'browser' as const, target: 'es2022', format: 'iife' as const }
const result = await build({ ...browser, entryPoints: ['src/audio/capture.worklet.ts'], write: false })
const define = {
  ...(await buildAcoustics(root)),
  __XIAOZHI_WORKLET__: JSON.stringify(result.outputFiles[0].text),
  __FVAD_WASM__: JSON.stringify(
    readFileSync(new URL(import.meta.resolve('@echogarden/fvad-wasm/fvad.wasm'))).toString('base64'),
  ),
}
await build({ ...browser, define, loader:{'.css':'text'}, entryPoints: ['src/client.ts'], outfile: 'dist/client.js' })
