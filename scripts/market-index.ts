// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import manifest from '../package.json' with { type: 'json' }
import { compare, latest, repository, stable } from '../src/updates/catalog.ts'

// Resolve a committed tree first. The following metadata-only commit can then pin it.
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const commit = git('rev-parse', 'HEAD')
const pkg = JSON.parse(git('show', commit + ':package.json'))
if (
  !/^[a-f0-9]{40}$/.test(commit) ||
  !stable(pkg.version) ||
  pkg.version !== manifest.version ||
  pkg.name !== manifest.name ||
  pkg.homepage !== repository ||
  !pkg.dsh?.bundle?.patch ||
  !pkg.engines?.dsh
)
  throw Error('Invalid client release')
const path = 'market/index.json'
const prior = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined
const base = latest(prior)
if (prior && !base) throw Error('Invalid existing index')
if (base && compare(pkg.version, base.version) <= 0)
  throw Error('A release must increase the indexed version')
const row = {
  version: pkg.version,
  publishTimestamp: Number(git('show', '-s', '--format=%ct', commit)),
  source: { type: 'git', url: repository, commit },
  engines: { dsh: pkg.engines.dsh },
}
const index = {
  format: 1,
  title: { zh: '小智客户端', en: 'Xiaozhi Client' },
  plugins: [
    {
      name: pkg.name,
      title: { zh: '小智客户端', en: 'Xiaozhi Client' },
      author: pkg.author,
      description: {
        zh: '语音对话、离线唤醒和 DSH 任务回执查询。',
        en: 'Voice calls, offline wake words and DSH task queries.',
      },
      homepage: repository,
      icon: `https://raw.githubusercontent.com/geek-old-bai/dsh-xiaozhi-client/${commit}/icon.svg`,
      repository: { url: repository },
      versions: [row, ...(prior?.plugins[0].versions ?? [])].slice(0, 64),
    },
  ],
}
if (latest(index)?.commit !== commit) throw Error('Invalid release target')
mkdirSync('market', { recursive: true })
writeFileSync(path, JSON.stringify(index, null, 2) + '\n')
console.log(pkg.name, pkg.version, commit, path)
