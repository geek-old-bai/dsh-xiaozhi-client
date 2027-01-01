// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { migrate } from '../scripts/repair-desktop-store.ts'

function profile(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-store-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'package.json')
  const lock = join(root, 'pnpm-lock.yaml')
  writeFileSync(
    file,
    JSON.stringify({ dsh: { profile: { bundles: ['sample'] } }, dependencies: { sample: '1.0.0' } }),
  )
  writeFileSync(lock, 'original')
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: [.]')
  const modules = join(root, 'node_modules')
  const metadata = join(modules, '.modules.yaml')
  const target = join(root, 'Library', 'pnpm', 'store', 'v11')
  const old = 'storeDir: /Users/test/Library/pnpm/store/v10\n'
  mkdirSync(modules)
  writeFileSync(metadata, old)
  function install() {
    mkdirSync(join(modules, 'sample'), { recursive: true })
    writeFileSync(join(modules, 'sample/package.json'), '{}')
    writeFileSync(metadata, JSON.stringify({ storeDir: target }))
  }
  return { root, modules, metadata, target, old, install, lock }
}
test('预检只读，实际迁移保留旧依赖，重复执行无副作用', (t) => {
  const { root, metadata, target, old, install } = profile(t)
  const before = readdirSync(root)
  assert.match(
    migrate(root, target, false, () => assert.fail()),
    /冲突/,
  )
  assert.deepEqual(readdirSync(root), before)
  assert.match(migrate(root, target, true, install), /切换/)
  const backup = readdirSync(root).find((f) => f.startsWith('.xiaozhi-store-backup-'))!
  assert.equal(readFileSync(join(root, backup, 'node_modules', '.modules.yaml'), 'utf8'), old)
  assert.equal(JSON.parse(readFileSync(metadata, 'utf8')).storeDir, target)
  assert.match(
    migrate(root, target, true, () => assert.fail()),
    /无需修复/,
  )
})
for (const scenario of ['下载失败', '锁文件改变', '插件缺失']) {
  test(scenario + '时恢复目录和配置', (t) => {
    const { root, metadata, target, old, install, lock, modules } = profile(t)
    assert.throws(
      () =>
        migrate(root, target, true, () => {
          if (scenario === '下载失败') throw Error('offline')
          if (scenario === '插件缺失') {
            mkdirSync(modules)
            writeFileSync(metadata, JSON.stringify({ storeDir: target }))
          } else {
            install()
            writeFileSync(lock, 'changed')
          }
        }),
      /已恢复/,
    )
    assert.equal(readFileSync(metadata, 'utf8'), old)
    assert.equal(readFileSync(lock, 'utf8'), 'original')
    assert.equal(existsSync(join(root, '.xiaozhi-store-repair.lock')), false)
  })
}
test('拒绝不相关的存储迁移或并发操作', (t) => {
  const { root, metadata, target, old } = profile(t)
  assert.throws(() => migrate(root, join(root, 'v12'), true, () => assert.fail()), /仅处理/)
  mkdirSync(join(root, '.xiaozhi-store-repair.lock'))
  assert.throws(() => migrate(root, target, true, () => assert.fail()), /EEXIST/)
  assert.equal(readFileSync(metadata, 'utf8'), old)
})
