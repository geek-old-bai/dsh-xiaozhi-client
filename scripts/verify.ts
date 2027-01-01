// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { execFileSync } from 'node:child_process'

// Use the invoking package manager, including standalone pnpm executables on Windows.
const cli = process.env.npm_execpath
if (!cli) throw Error('请通过 npm 或 pnpm 运行 test 或 pack:local。')
const [program, ...prefix] = /\.[cm]?js$/i.test(cli) ? [process.execPath, cli] : [cli]
const run = (...args: string[]) => execFileSync(program, [...prefix, ...args], { stdio: 'inherit' })

run('run', 'build')
run('run', 'check')
if (process.argv.includes('--pack')) run('pack')
