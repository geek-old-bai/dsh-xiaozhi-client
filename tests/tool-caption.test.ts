// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitCaption } from '../src/ui/chat/tool-caption.ts'

test('tool captions are separate from the actual response, no inferred success', () => {
  const answer = '现在所有任务都闲着，工作区11里有27个会话。'
  assert.deepEqual(splitCaption('% dsh_task_report...' + answer), {
    body: answer,
    names: ['dsh_task_report'],
    label: '查询任务状态',
  })
  assert.deepEqual(splitCaption('％ dsh_task_report… % dsh_task_report... % self.get_device_status...失败'), {
    body: '失败',
    names: ['dsh_task_report', 'self.get_device_status'],
    label: '工具调用',
  })
  assert.equal(splitCaption('% dsh_task_report...').body, '')
  assert.equal(splitCaption('% dsh_task_rep', true).body, '')
  assert.equal(splitCaption('% dsh_task_rep').body, '% dsh_task_rep')
  for (const text of [
    '任务完成 50% dsh_task_report...',
    '% 普通文字',
    '% 20...',
    '示例 % dsh_task_report...正文',
    'dsh_task_report...说明',
    '% <img src=x>...',
    '% hello...',
  ])
    assert.equal(splitCaption(text).body, text)
})
