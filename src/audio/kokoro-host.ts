// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { macLoadIssue, macLibraryDirectory } from './mac-sherpa.ts'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import Bzip2 from '@foxglove/wasm-bz2'
import { fetchModel, releaseSources } from './model-sources.ts'
import { wave } from '../speech.ts'
import type { KokoroStatus, SpeechResult } from '../voice-contract.ts'

/** Kokoro v1.1-zh/original fp32. The int8 archive is deliberately not offered:
 * its quantized ONNX path was slower than real time on the test CPU. */
const [url, mirror] = releaseSources('tts-models/kokoro-multi-lang-v1_1.tar.bz2')
export const kokoroArchive = {
  url,
  mirror,
  size: 364828737,
  hash: '6875844c082121da6e448dcb1e7f22f579042589e48611907a7d4913e88bed62',
  expanded: 426915840,
} as const
const folder = 'kokoro-multi-lang-v1_1'
const marker = '.kokoro-fp32.json'
const required = [
  ['model.onnx', 325561476, '99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f'],
  ['voices.bin', 53790720, 'e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c'],
  ['tokens.txt', 1111, '931ab2df2400cd65d580a22402024c2347ced8ae9ea300e545144b1aacc48e14'],
  ['lexicon-us-en.txt', 5956885, '7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14'],
  ['lexicon-zh.txt', 2122145, 'b8a5355d282c26b2e6b739c79dcf9a899f92abd7af3361f4039684b384da9486'],
  ['phone-zh.fst', 88630, '1ac2b6fa56b1442320c4de7db08353bab8963a2b57f365eebcdd3a2d3562f8d7'],
  ['date-zh.fst', 59154, 'eb8aa079ae3cb81d8f4404992f39d61a0cb990947512b5b8d1e54d1f6980e718'],
  ['number-zh.fst', 64482, '743f402181fcfebf76cc2f0546b71fa26476e626fbe4e460fb7b4c3a7a8bd5bd'],
] as const

type Progress = {
  source?: KokoroStatus['source']
  phase: 'idle' | 'downloading' | 'extracting' | 'verifying' | 'done' | 'error'
  loaded: number
  error?: string
}
let progress: Progress = { phase: 'idle', loaded: 0 }
let installing: Promise<void> | undefined

type NativeAudio = { samples: Float32Array; sampleRate: number }
type NativeTts = { generateAsync(input: unknown): Promise<NativeAudio> }
type Native = {
  OfflineTts: {
    new (config: unknown): NativeTts
    createAsync(config: unknown): Promise<NativeTts>
  }
  GenerationConfig: new (options: unknown) => unknown
}
let runtime: { dir: string; engine: NativeTts; native: Native } | undefined
let loading: Promise<{ dir: string; engine: NativeTts; native: Native }> | undefined
let queue: Promise<unknown> = Promise.resolve()

function dataRoot() {
  return resolve(
    process.env.XIAOZHI_KOKORO_ROOT || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'xiaozhi-tts'),
  )
}
function modelDir() {
  const override = process.env.XIAOZHI_KOKORO_MODEL
  return override ? resolve(override) : join(dataRoot(), folder)
}
function filesPresent(dir: string) {
  try {
    if (!existsSync(join(dir, 'espeak-ng-data')) || !existsSync(join(dir, 'dict'))) return false
    for (const [name, size] of required) {
      const path = join(dir, name)
      if (!existsSync(path) || statSync(path).size !== size) return false
    }
    return true
  } catch {
    return false
  }
}
function installed() {
  const dir = modelDir()
  if (process.env.XIAOZHI_KOKORO_MODEL) return filesPresent(dir)
  try {
    if (!existsSync(join(dataRoot(), marker))) return false
    const record = JSON.parse(
      // The marker is written only after archive and every required file hash pass.
      // It is not a trust boundary: the model files still have to exist.
      readFileSync(join(dataRoot(), marker), 'utf8'),
    ) as { archive?: string }
    return record.archive === kokoroArchive.hash && filesPresent(dir)
  } catch {
    return false
  }
}

export function kokoroStatus(): KokoroStatus {
  const ready = installed()
  return {
    installed: ready,
    source: ready ? undefined : progress.source,
    installing: !!installing,
    phase: ready ? 'done' : progress.phase === 'done' ? 'idle' : progress.phase,
    loaded: ready ? kokoroArchive.size : progress.loaded,
    size: kokoroArchive.size,
    ...(progress.error && !ready ? { error: progress.error } : {}),
  }
}

function hashFile(path: string) {
  return new Promise<string>((resolveHash, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolveHash(hash.digest('hex')))
    stream.on('error', reject)
  })
}

async function extract(archive: string, target: string, bzip2: boolean) {
  await new Promise<void>((resolveExtract, reject) => {
    const child = spawn('tar', [bzip2 ? '-xjf' : '-xf', archive, '-C', target], {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let detail = ''
    child.stderr?.on('data', (chunk) => {
      if (detail.length < 400) detail += String(chunk)
    })
    child.on('error', (error) => reject(error))
    child.on('close', (code) => {
      if (code === 0) resolveExtract()
      else reject(Error(detail.trim() || 'tar exit ' + code))
    })
  })
}

async function downloadKokoro(partial: string, lifetime: AbortSignal) {
  for (const url of [kokoroArchive.url, kokoroArchive.mirror]) {
    lifetime.throwIfAborted()
    const source = url === kokoroArchive.url ? '官方' : 'gh-proxy.com'
    progress = { phase: 'downloading', loaded: 0, source }
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, lifetime, AbortSignal.timeout(1800000)])
    let stall: ReturnType<typeof setTimeout> | undefined
    const arm = () => {
      clearTimeout(stall)
      stall = setTimeout(() => controller.abort(), 30000)
    }
    try {
      arm()
      const response = await fetchModel(url, signal)
      if (response.status !== 200 || !response.body) throw Error('网络下载失败')
      const length = response.headers.get('content-length')
      if (length !== null && Number(length) !== kokoroArchive.size) throw Error('模型包大小不符')
      const file = await open(partial, 'w')
      try {
        const reader = response.body.getReader()
        while (true) {
          const { done, value } = await reader.read()
          signal.throwIfAborted()
          if (done) break
          if (!value.byteLength) continue
          arm()
          const loaded = progress.loaded + value.byteLength
          if (loaded > kokoroArchive.size) throw Error('模型包过大')
          await file.writeFile(value)
          progress = { phase: 'downloading', loaded, source }
        }
      } finally {
        await file.close()
      }
      clearTimeout(stall)
      progress = { phase: 'verifying', loaded: kokoroArchive.size, source }
      if (statSync(partial).size !== kokoroArchive.size) throw Error('模型包大小不符')
      if ((await hashFile(partial)) !== kokoroArchive.hash) throw Error('模型包 SHA-256 校验失败')
      lifetime.throwIfAborted()
      return
    } catch (error) {
      lifetime.throwIfAborted()
      if (
        error instanceof Error &&
        'code' in error &&
        ['ENOSPC', 'EROFS', 'EACCES', 'EPERM', 'EIO', 'EDQUOT'].includes(String(error.code))
      )
        throw Error('无法写入模型，请检查磁盘空间和目录权限。')
      if (url === kokoroArchive.mirror) throw Error('Kokoro 官方源和镜像均下载或校验失败，请检查网络后重试。')
      await rm(partial, { force: true })
    } finally {
      clearTimeout(stall)
      controller.abort()
    }
  }
}

async function installKokoro(lifetime: AbortSignal) {
  const root = dataRoot()
  const target = join(root, folder)
  const temp = join(root, '.extract')
  const partial = join(root, folder + '.tar.bz2.partial')
  const archive = join(root, folder + '.tar.bz2')
  const tar = join(root, folder + '.tar')
  try {
    await mkdir(root, { recursive: true })
    await rm(temp, { recursive: true, force: true })
    await downloadKokoro(partial, lifetime)
    await rename(partial, archive)
    progress = { phase: 'extracting', loaded: kokoroArchive.size }
    await mkdir(temp, { recursive: true })
    // Windows' bundled bsdtar has no bzip2 filter on some machines. Prefer
    // the system extractor, then fall back to the already-vendored WASM bz2
    // decoder and extract the uncompressed tar with the same system tar.
    await extract(archive, temp, true).catch(async () => {
      await rm(temp, { recursive: true, force: true })
      await mkdir(temp, { recursive: true })
      const compressed = new Uint8Array(await readFile(archive))
      const bzip = await Bzip2.init()
      const expanded = bzip.decompress(compressed, kokoroArchive.expanded)
      await writeFile(tar, expanded)
      await rm(archive, { force: true })
      await extract(tar, temp, false)
      await rm(tar, { force: true })
    })
    const source = join(temp, folder)
    if (!filesPresent(source)) throw Error('模型文件不完整')
    for (const [name, , expected] of required) {
      if ((await hashFile(join(source, name))) !== expected) throw Error('模型文件校验失败')
    }
    progress = { phase: 'verifying', loaded: kokoroArchive.size }
    await rm(target, { recursive: true, force: true })
    await rename(source, target)
    await writeFile(join(root, marker), JSON.stringify({ archive: kokoroArchive.hash, version: 1 }))
    await rm(temp, { recursive: true, force: true })
    await rm(archive, { force: true })
    await rm(tar, { force: true })
    progress = { phase: 'done', loaded: kokoroArchive.size }
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
    const checksumOrExtract =
      error instanceof Error && /SHA-256|校验|不完整|大小|过大|tar /.test(error.message)
    progress = {
      phase: 'error',
      loaded: 0,
      error:
        (checksumOrExtract ? 'Kokoro 模型文件校验或解包失败：' : '') +
        (detail || '下载 Kokoro 模型失败，请检查网络、磁盘空间或系统 tar 后重试。'),
    }
    try {
      await rm(partial, { force: true })
      await rm(archive, { force: true })
      await rm(tar, { force: true })
      await rm(temp, { recursive: true, force: true })
    } catch {}
  }
}

/** Start or join an explicit, user-requested model download. Returns at once. */
export function startKokoroInstall(lifetime = new AbortController().signal) {
  if (installed() || installing) return kokoroStatus()
  installing = installKokoro(lifetime).finally(() => {
    installing = undefined
  })
  return kokoroStatus()
}

function serial<T>(job: () => Promise<T>): Promise<T> {
  const result = queue.then(job, job)
  queue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

class KokoroRuntimeError extends Error {}
async function loadKokoro() {
  const dir = modelDir()
  if (!installed()) throw Error('Kokoro 模型未下载')
  if (runtime?.dir === dir) return runtime
  if (!loading) {
    const task = (async () => {
      const require = createRequire(import.meta.url)
      let native: Native
      try {
        if (process.platform === 'darwin') {
          const dir = macLibraryDirectory(process.arch)
          if (dir) require(join(dir, 'sherpa-onnx.node'))
        }
        native = require('sherpa-onnx-node') as Native
      } catch (error) {
        throw new KokoroRuntimeError(
          process.platform === 'darwin'
            ? macLoadIssue(process.arch, error)
            : 'Kokoro 原生推理库加载失败，请检查 Sherpa 依赖。',
        )
      }
      const config = {
        model: {
          kokoro: {
            model: join(dir, 'model.onnx'),
            voices: join(dir, 'voices.bin'),
            tokens: join(dir, 'tokens.txt'),
            dataDir: join(dir, 'espeak-ng-data'),
            dictDir: join(dir, 'dict'),
            lexicon: join(dir, 'lexicon-us-en.txt') + ',' + join(dir, 'lexicon-zh.txt'),
            lang: 'multi',
            lengthScale: 1,
          },
          debug: false,
          numThreads: 4,
          provider: 'cpu',
        },
        ruleFsts:
          join(dir, 'phone-zh.fst') + ',' + join(dir, 'date-zh.fst') + ',' + join(dir, 'number-zh.fst'),
        ruleFars: '',
        maxNumSentences: 1,
      }
      const engine = await native.OfflineTts.createAsync(config)
      const loaded = { dir, engine, native }
      runtime = loaded
      return loaded
    })()
    loading = task
    task.catch(() => {
      if (loading === task) loading = undefined
    })
  }
  if (!loading) throw Error('Kokoro 模型加载失败')
  return await loading
}

function pcm16(samples: Float32Array) {
  const pcm = Buffer.allocUnsafe(samples.length * 2)
  for (let i = 0; i < samples.length; i++) {
    const value = Number.isFinite(samples[i]) ? Math.max(-1, Math.min(1, samples[i]!)) : 0
    pcm.writeInt16LE(Math.round(value * 32767), i * 2)
  }
  return pcm
}

/** Synthesize one short reading unit with Kokoro fp32. Returns undefined when
 * the model/runtime is unavailable so the host can report a stable reason
 * without silently switching a Kokoro-selected user to Windows SAPI. */
export async function kokoroSpeak(
  text: string,
  language: 'zh-CN' | 'en-US',
  slow: boolean,
  signal: AbortSignal,
): Promise<SpeechResult | undefined> {
  if (!installed())
    return {
      ok: false,
      message: 'Kokoro 本机朗读模型尚未下载，请到语音设置下载模型，或切回系统语音。',
    }
  if (signal.aborted) return undefined
  try {
    return await serial(async () => {
      signal.throwIfAborted()
      const { engine, native } = await loadKokoro()
      if (signal.aborted) return undefined
      const audio = await engine.generateAsync({
        text,
        generationConfig: new native.GenerationConfig({
          sid: language === 'en-US' ? 0 : 48,
          speed: slow ? 0.8 : 1,
          silenceScale: 0.2,
        }),
      })
      if (signal.aborted) return undefined
      if (!audio.samples?.length || !audio.samples.some((v) => Number.isFinite(v) && Math.abs(v) > 0.0001))
        return { ok: false, message: 'Kokoro 未生成有效声音，请更换文本或检查模型。' }
      const pcm = pcm16(audio.samples)
      try {
        return { ok: true, data: wave(pcm, audio.sampleRate).toString('base64') }
      } finally {
        pcm.fill(0)
      }
    })
  } catch (error) {
    if (signal.aborted) return undefined
    if (error instanceof KokoroRuntimeError) return { ok: false, message: error.message }
    return { ok: false, message: 'Kokoro 本机朗读加载或合成失败，请检查模型文件或稍后重试。' }
  }
}
