// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { build, type Plugin } from 'esbuild'
import { createHash } from 'node:crypto'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

export const clientBanner = `/* Generated from TypeScript. Edit src/ only. */
/*! dsh-xiaozhi-client | https://github.com/geek-old-bai/dsh-xiaozhi-client
 * Original code: Copyright (c) 2026 geek-old-bai. MIT License (see LICENSE).
 * Third-party components retain their own licenses. See THIRD_PARTY_NOTICES.md.
 */`

const deps = fileURLToPath(new URL('../node_modules/', import.meta.url))
// sherpa-onnx is vendored because the upstream npm wasm does not export the
// speaker-embedding C API. The vendored build only adds exports (and uses
// -sEXPORTED_FUNCTIONS=@file to stay under the Windows command-line limit).
const vendorSherpa = fileURLToPath(new URL('../vendor/sherpa-onnx/', import.meta.url))
const aec = '@ai-ecoverse/wasm-webrtc-audio-processing'
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const bindings: Record<string, string> = {
  'sherpa-onnx-wasm-nodejs.js': '9fcbf70667de2a78aaa3139be766599fb732458be907bb41650cebc5b700e37b',
  'sherpa-onnx-kws.js': '1f136505992ae7b2ae758866869a740670eb0b15fe68ad98e880d24ea6c9f857',
  'sherpa-onnx-vad.js': '40b7e97523406e882b25f707471af67cba2f57718f7de7178c235a2bb3163568',
  'sherpa-onnx-asr.js': '191ee3602b62191c8d19a9cfa66d5f3a10f454365fafada3b56ed728d70b1302',
}
function checked(file: string, expected: string) {
  const bytes = readFileSync(file)
  if (!expected || sha(bytes) !== expected) throw Error('语音文件校验失败 · ' + basename(file))
  return bytes
}

// The official universal WASM npm build attaches NODERAWFS for the Node CLI.
// In a browser worker expose only the in-memory filesystem and two factories.
// Fail the build on any upstream change, even if a marker still happens to match.
const browserAdapter: Plugin = {
  name: 'sherpa-memfs',
  setup(b) {
    b.onLoad({ filter: /sherpa-onnx-.*\.js$/ }, ({ path }) => {
      const name = basename(path)
      let contents = checked(path, bindings[name]).toString('utf8')
      if (name.endsWith('-nodejs.js')) {
        // Emscripten 5 (the vendored speaker build) loads node:path
        // unconditionally, even in a Worker. Route it through the bundled
        // path-browserify alias so no Node builtin is required at runtime.
        const nodePath = 'var nodePath=require("node:path");'
        if (!contents.includes(nodePath)) throw Error('Sherpa loader mismatch')
        contents = contents.replace(nodePath, 'var nodePath=require("path");')
        const start = contents.indexOf('FS.staticInit();if(ENVIRONMENT_IS_NODE)')
        const end = contents.indexOf('{if(Module["noExitRuntime"])', start)
        const tail = contents.lastIndexOf('if(typeof exports===')
        if (start < 0 || end <= start || tail <= end) throw Error('Sherpa loader mismatch')
        contents =
          contents.slice(0, start) +
          'FS.staticInit();' +
          contents.slice(end, tail) +
          ';export default Module'
      } else {
        const tail = contents.lastIndexOf('if (typeof process ==')
        if (tail < 0) throw Error('Sherpa bindings mismatch')
        const exportName = name.endsWith('kws.js')
          ? 'createKws'
          : name.endsWith('asr.js')
            ? 'createOnlineRecognizer'
            : 'createVad'
        contents = contents.slice(0, tail) + `export {${exportName}}`
      }
      const notice =
        '/*! ' + name + ' modified by geek-old-bai for browser workers. See dist/licenses/NOTICE.md. */'
      return { contents: notice + '\n' + contents, loader: 'js' }
    })
  },
}

export async function buildAcoustics(folder: string) {
  const models = join(folder, 'models')
  const dest = join(folder, 'dist')
  const options = {
    bundle: true,
    format: 'iife' as const,
    platform: 'browser' as const,
    target: 'es2022',
    charset: 'utf8' as const,
    minify: true,
    write: false as const,
    legalComments: 'inline' as const,
    banner: { js: clientBanner },
  }
  const engine = await build({
    ...options,
    entryPoints: [join(folder, 'src/audio/speech.worker.ts')],
    define: { 'globalThis.process': 'undefined', process: 'undefined' },
    alias: {
      path: join(deps, 'path-browserify/index.js'),
      'sherpa-onnx/sherpa-onnx-wasm-nodejs.js': join(vendorSherpa, 'sherpa-onnx-wasm-nodejs.js'),
    },
    external: ['fs', 'crypto', 'node:fs', 'node:crypto', 'node:tty', 'url', 'node:path', 'module'],
    plugins: [browserAdapter],
  })
  const extractor = await build({
    ...options,
    entryPoints: [join(folder, 'src/audio/unpack.worker.ts')],
    loader: { '.wasm': 'dataurl' },
    define: { process: 'undefined', 'globalThis.process': 'undefined' },
    external: ['fs', 'path', 'crypto', 'node:fs', 'node:path'],
  })
  const payloads = [
    engine.outputFiles[0].contents,
    checked(
      join(vendorSherpa, 'sherpa-onnx-wasm-nodejs.wasm'),
      '51354c71e960ee8200957e3c1dcdbed10d88cb257593118bf7c002bce83c2115',
    ),
    checked(
      join(deps, aec, 'dist/webrtc-audio-processing.wasm'),
      '3f3e9317a226a11053db4ef8899e08b632e04bfb35cba6fe08f32e7a387f95e7',
    ),
    extractor.outputFiles[0].contents,
  ]
  const header = Buffer.alloc(payloads.length * 4)
  payloads.forEach((v, i) => header.writeUInt32LE(v.byteLength, i * 4))
  const packed = gzipSync(Buffer.concat([header, ...payloads]), { level: 6 })
  const digest = sha(packed)
  // Preserve the previous worker while an open DSH window still references it.
  const version: unknown = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw Error('语音模块版本无效')
  const chunk = 'client.speech' + version.replaceAll('.', '') + '.js'
  const define = { __AUDIO_CHUNK__: JSON.stringify(chunk), __AUDIO_DIGEST__: JSON.stringify(digest) }
  const result = await build({
    ...options,
    entryPoints: [join(folder, 'src/audio/packed.ts')],
    define: { ...define, __PACKED_AUDIO__: JSON.stringify('__BASE64_PACK__') },
  })
  const [pre, post, ...extra] = result.outputFiles[0].text.split('__BASE64_PACK__')
  if (!post || extra.length) throw Error('语音模块打包失败')
  writeFileSync(join(dest, chunk), pre + packed.toString('base64') + post)
  const licenses = join(dest, 'licenses')
  mkdirSync(licenses, { recursive: true })
  for (const file of readdirSync(models)) {
    if (/\.(?:txt|md)$/.test(file) && file !== 'tokens.txt')
      copyFileSync(join(models, file), join(licenses, file))
  }
  for (const [src, name] of [
    ['ws/LICENSE', 'LICENSE-ws.txt'],
    ['@foxglove/wasm-bz2/LICENSE', 'LICENSE-foxglove-bz2.txt'],
    ['tslib/LICENSE.txt', 'LICENSE-tslib.txt'],
    [aec + '/LICENSE', 'LICENSE-AEC3.txt'],
    [aec + '/THIRD-PARTY-NOTICES.md', 'THIRD-PARTY-AEC3.md'],
    ['pinyin-pro/LICENSE', 'LICENSE-pinyin-pro.txt'],
    ['path-browserify/LICENSE', 'LICENSE-path-browserify.txt'],
  ])
    copyFileSync(join(deps, src), join(licenses, name))
  console.log('离线推理运行库（无权重） ·', packed.length, 'bytes ·', digest.slice(0, 12))
  return define
}
