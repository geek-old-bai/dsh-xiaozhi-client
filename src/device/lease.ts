// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { lstatSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DeviceError } from './bootstrap.ts'

/** A temporary DSH profile and a normal desktop can resolve to one software
 * device. Claim the identity directory before OTA, with no id or account data
 * in the claim file. Exit, socket failure and disconnect release ownership. */
const busy = () => new DeviceError('IN_USE', '这台小智正在另一处通话。请先在原窗口结束通话，再回来连接。')
const problem = () => new DeviceError('LEASE', '无法检查本机小智的通话状态。请检查设备配置目录的写入权限。')
function read(file: string) {
  const info = lstatSync(file)
  if (!info.isFile() || info.isSymbolicLink() || info.size > 96) throw problem()
  return readFileSync(file, 'utf8')
}
function stale(ticket: string) {
  const match = /^([1-9][0-9]{0,9}) [0-9a-f-]{36}$/.exec(ticket)
  if (!match) return false
  const pid = Number(match[1])
  if (pid > 0x7fffffff) return false
  try {
    // Signal zero checks process existence only, and sends no signal.
    process.kill(pid, 0)
    return false
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ESRCH'
  }
}
export function claimDevice(directory: string) {
  const file = join(directory, 'voice-session.claim')
  const ticket = process.pid + ' ' + randomUUID()
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeFileSync(file, ticket, { flag: 'wx', mode: 0o600 })
      let released = false
      const release = () => {
        if (released) return
        released = true
        process.off('exit', release)
        try {
          if (read(file) === ticket) unlinkSync(file)
        } catch {
          /* never remove an unreadable or replaced claim */
        }
      }
      process.once('exit', release)
      return release
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw problem()
      try {
        const previous = read(file)
        if (!stale(previous)) throw busy()
        if (read(file) === previous) unlinkSync(file)
      } catch (reason) {
        if (reason instanceof DeviceError) throw reason
        if ((reason as NodeJS.ErrnoException).code !== 'ENOENT') throw problem()
      }
    }
  }
  throw busy()
}
