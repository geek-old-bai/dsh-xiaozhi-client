// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import assert from 'node:assert/strict'
import test from 'node:test'
import { bindSidebarEntry, createVisibility } from '../src/ui/visibility.ts'

test('only the sidebar entry is registered again when visibility or language changes', () => {
  const manager = createVisibility(new AbortController().signal)
  const events: string[] = []
  let translate: (() => void) | undefined
  const release = bindSidebarEntry(
    manager,
    () => {
      events.push('mount')
      return () => {
        events.push('release')
      }
    },
    (fn) => {
      translate = fn
      return () => {
        translate = undefined
      }
    },
  )
  const policy = manager.control({ floating: false })
  assert.deepEqual(events, ['mount'])
  policy.update({ sidebar: false })
  translate?.()
  assert.deepEqual(events, ['mount', 'release'])
  policy.update({ sidebar: false, floating: false })
  policy.dispose()
  policy.update({ sidebar: false })
  translate?.()
  release()
  manager.control({ sidebar: false }).dispose()
  assert.deepEqual(events, ['mount', 'release', 'mount', 'release', 'mount', 'release'])
  assert.equal(translate, undefined)
})

test('independent owners restore visibility without revealing a still-hidden entry', () => {
  const life = new AbortController()
  const manager = createVisibility(life.signal)
  const a = manager.control({ sidebar: false })
  const b = manager.control({ sidebar: false, floating: false })
  a.dispose()
  assert.deepEqual(manager.get(), { sidebar: false, floating: false })
  const events: string[] = []
  const release = bindSidebarEntry(
    manager,
    () => {
      events.push('mount')
      return () => {
        events.push('release')
      }
    },
    () => () => {},
  )
  assert.deepEqual(events, [])
  b.update({ floating: false })
  assert.deepEqual(manager.get(), { sidebar: true, floating: false })
  b.dispose()
  b.dispose()
  assert.deepEqual(manager.get(), { sidebar: true, floating: true })
  life.abort()
  assert.throws(() => manager.control({ sidebar: false }))
  release()
  assert.deepEqual(events, ['mount', 'release'])
})
