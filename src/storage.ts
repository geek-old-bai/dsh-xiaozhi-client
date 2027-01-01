// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { homedir } from 'node:os'
import { join } from 'node:path'
export function storage(kind: 'official' | 'loopback') {
  return join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'dsh-xiaozhi-client', kind)
}
