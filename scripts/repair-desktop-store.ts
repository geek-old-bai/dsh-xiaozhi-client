// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmdirSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// No install hook. DSH must be closed and the operator must explicitly request migration.
function storeOf(modules: string) {
  const text = readFileSync(join(modules, '.modules.yaml'), 'utf8')
  const value = text.trimStart().startsWith('{')
    ? JSON.parse(text).storeDir
    : /^storeDir:\s*(.+)$/m
        .exec(text)?.[1]
        .trim()
        .replace(/^['"]|['"]$/g, '')
  if (typeof value !== 'string' || !value) throw Error('无法识别原 pnpm 存储路径。')
  return resolve(value)
}

export function migrate(profile: string, target: string, apply: boolean, install: () => void) {
  const modules = join(profile, 'node_modules')
  if (!lstatSync(profile).isDirectory() || !lstatSync(modules).isDirectory())
    throw Error('请检查桌面配置目录。无法自动处理链接目录。')
  const files = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']
  for (const name of files) {
    if (!lstatSync(join(profile, name)).isFile()) throw Error('需要常规文件 ' + name)
  }
  const pkg = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
  if (!Array.isArray(pkg.dsh?.profile?.bundles)) throw Error('缺少 DSH 桌面插件清单。')
  const previous = storeOf(modules)
  if (previous === resolve(target)) return '当前存储已匹配，无需修复。'
  if (basename(previous) !== 'v10' || basename(target) !== 'v11')
    throw Error('此工具仅处理 v10 → v11 的桌面存储迁移。')
  if (!apply) return '检测到 v10 → v11 冲突。退出 DSH 后加 --apply 执行修复。'

  const guard = join(profile, '.xiaozhi-store-repair.lock')
  mkdirSync(guard)
  try {
    if (storeOf(modules) !== previous) throw Error('依赖目录已变化，请重新检查。')
    const backup = mkdtempSync(join(profile, '.xiaozhi-store-backup-'))
    console.log('原依赖与配置备份位置', backup)
    for (const name of files) copyFileSync(join(profile, name), join(backup, name))
    renameSync(modules, join(backup, 'node_modules'))
    try {
      install()
      if (storeOf(modules) !== resolve(target)) throw Error('安装后的存储路径不匹配。')
      for (const name of files) {
        if (!readFileSync(join(profile, name)).equals(readFileSync(join(backup, name))))
          throw Error('配置或锁文件出现意外变更。')
      }
      for (const key of ['dependencies', 'devDependencies']) {
        for (const name of Object.keys(pkg[key] ?? {})) {
          if (!existsSync(join(modules, name, 'package.json'))) throw Error('插件未恢复到位 ' + name)
        }
      }
    } catch (error) {
      if (existsSync(modules)) renameSync(modules, join(backup, 'failed-node_modules'))
      renameSync(join(backup, 'node_modules'), modules)
      for (const name of files) copyFileSync(join(backup, name), join(profile, name))
      throw Error('迁移失败，已恢复原依赖和配置。' + String(error))
    }
    return '已切换到 v11，原清单和锁文件保持不变。请重新打开 DSH 并重试 Git 安装。'
  } finally {
    rmdirSync(guard)
  }
}

function main() {
  if (process.platform !== 'darwin') throw Error('此命令用于出现 v10 → v11 冲突的 Mac。')
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length && args[0] !== '--apply')) throw Error('参数仅支持 --apply。')
  const running = spawnSync('/usr/bin/pgrep', [
    '-f',
    '/DeepSeek Harness[.]app/Contents/MacOS/DeepSeek Harness( |$)',
  ])
  if (running.status !== 1) throw Error('请先保存工作，按 Command + Q 完全退出 DeepSeek Harness。')
  const profile = resolve(process.env.DSH_HOME || join(homedir(), '.dsh'), 'profiles', 'desktop')
  const deps = [
    join('/Applications', 'DeepSeek Harness.app'),
    join(homedir(), 'Applications', 'DeepSeek Harness.app'),
  ]
    .map((dir) => join(dir, 'Contents', 'Resources', 'runtime', 'primary-runtime', 'dependencies'))
    .find((dir) => existsSync(join(dir, 'pnpm/bin/pnpm.mjs')) && existsSync(join(dir, 'node/bin/node')))
  if (!deps) throw Error('未找到 DeepSeek Harness 桌面版自带的 Node 和 pnpm。')
  const node = join(deps, 'node/bin/node')
  const pnpm = join(deps, 'pnpm/bin/pnpm.mjs')
  const cwd = profile
  const target = execFileSync(node, [pnpm, 'store', 'path'], { cwd, encoding: 'utf8' }).trim()
  console.log('DSH 桌面配置', profile)
  console.log(
    migrate(profile, target, args[0] === '--apply', () => {
      execFileSync(node, [pnpm, 'install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile'], {
        cwd,
        stdio: 'inherit',
      })
    }),
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
