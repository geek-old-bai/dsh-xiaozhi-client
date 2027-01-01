// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { spokenSummary } from '../src/reports/summary.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { current, followLocale, subscribe } from '../src/locale/current.ts'
import { locale } from '../src/locale/view.ts'
import { language, cue, locales, reportText, reports } from '../src/locale/report.ts'
import { labels } from '../src/locale/labels.ts'
import { TaskReports, type EventSource } from '../src/reports/host.ts'
import { McpRegistry } from '../src/mcp/registry.ts'

test('active language follows DSH including pack and region changes, then disposes', () => {
  let active = 'zh-Hans'
  let update: (() => void) | undefined
  const dispose = followLocale({
    getSnapshot: () => ({ active }),
    subscribe(fn) {
      update = fn
      return () => {
        update = undefined
      }
    },
  })
  const changes: string[] = []
  const off = subscribe(() => changes.push(current()))
  for (const next of ['en_US', 'en-GB', 'fr', 'pt-BR', 'ja-JP', 'zh-CN']) {
    active = next
    update?.()
    assert.equal(current(), language(next))
    assert.equal(
      locale.text('小智客户端'),
      next === 'zh-CN' ? '小智客户端' : labels['小智客户端'][locales.indexOf(current()) - 1],
    )
    assert.equal(locale.text('custom'), 'custom')
  }
  off()
  dispose()
  assert.equal(update, undefined)
  assert.deepEqual(changes, ['en', 'fr', 'pt', 'ja', 'zh'])
  assert.equal(language('unknown'), 'en')
  assert.equal(language(undefined), 'zh')
})
test('all primary labels, status and spoken instructions have a translation', () => {
  for (const [key, row] of Object.entries({ ...reports, ...labels })) {
    assert.equal(row.length, locales.length - 1, key)
    assert.ok(
      row.every((x) => x.trim()),
      key,
    )
  }
  for (const id of locales) {
    assert.match(cue(id), /dsh_task_report/)
    assert.match(cue(id, true), /dsh_task_report/)
    assert.ok(cue(id).length <= 120)
  }
})
test('queued background receipts and live status follow language at read time, without replay or leaking sensitive text', () => {
  let emit!: Parameters<EventSource>[0]
  const q = new TaskReports(
    new McpRegistry(),
    (fn) => {
      emit = fn
      return () => {}
    },
    () => {},
  )
  q.focus('a', false, 'zh')
  for (const id of ['a', 'b']) {
    emit({ id }, { type: 'turn/start', seq: 1, data: {} })
    emit(
      { id },
      {
        type: 'assistant/message',
        seq: 2,
        data: {
          message: { content: [{ type: 'text', text: id === 'a' ? '小熊抱着苹果。' : '密码 123456' }] },
        },
      },
    )
    emit({ id }, { type: 'turn/end', seq: 3, data: { reason: { kind: 'completed' } } })
  }
  assert.ok(q.begin())
  for (const lang of locales) {
    q.focus('a', false, lang)
    assert.equal(
      q.read(),
      reportText(lang, '当前对话，') + reportText(lang, '本轮已完成。') + '小熊抱着苹果。',
    )
  }
  q.end()
  q.focus('a', true, 'fr-FR')
  assert.equal(q.read(), reportText('fr', '当前对话正在处理任务。'))
  assert.ok(q.begin())
  assert.equal(
    q.read(),
    reportText('fr', '后台对话，') +
      reportText('fr', '本轮已完成。') +
      reportText('fr', '详情请在电脑上查看。'),
  )
  q.end()
  assert.equal(q.pending, false)
  q.close()
})
test('sensitive information in supported locales suppresses the entire excerpt', () => {
  for (const word of [
    'パスワード',
    '비밀번호',
    'contraseña',
    'mot de passe',
    'Passwort',
    'пароль',
    'senha',
  ]) {
    assert.equal(spokenSummary('Completed. ' + word + ' abc.'), undefined)
  }
})
