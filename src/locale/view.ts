// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { current, subscribe } from './current.ts'
import { lookup, reports, type Dictionary } from './report.ts'
import { labels, detail } from './labels.ts'
import type { ClientLocale } from '../../types/ui.d.ts'

function text(source: string, extra: Dictionary = {}): string {
  const translated = translate(source, extra)
  if (
    typeof navigator !== 'undefined' &&
    /^Mac/i.test(navigator.platform) &&
    source.includes('Windows 系统语音')
  )
    return translated.replaceAll('Windows 系统语音', 'macOS 系统声音').replaceAll('Windows', 'macOS')
  return translated
}

function translate(source: string, extra: Dictionary): string {
  const id = current()
  if (id === 'zh') return source
  const plain = source.trim()
  const table = Object.hasOwn(extra, plain)
    ? extra
    : Object.hasOwn(labels, plain)
      ? labels
      : Object.hasOwn(detail, plain)
        ? detail
        : reports
  const translated = lookup(id, table, plain)
  if (translated !== plain) return source.replace(plain, () => translated)
  if (plain.endsWith(' (Esc)')) return text(plain.slice(0, -6), extra) + ' (Esc)'
  const timer = /^本机 (\d+:\d+) 后隐藏$/.exec(plain)
  if (timer) return text('本机 {time} 后隐藏', extra).replace('{time}', timer[1])
  const minutes = /^(\d+) 分钟$/.exec(plain)
  if (minutes) return minutes[1] + ' min'
  const unit = /^(\d+(?:\.\d+)?) (毫秒|秒)$/.exec(plain)
  if (unit) return unit[1] + (unit[2] === '秒' ? ' s' : ' ms')
  if (plain.startsWith('下载 ')) return text('下载', extra) + ' ' + text(plain.slice(3), extra)
  if (plain.includes(' · '))
    return source.replace(plain, () =>
      plain
        .split(' · ')
        .map((s) => text(s, extra))
        .join(' · '),
    )
  return source
}

// Only bind plugin-owned controls. Do not scan transcripts, drafts, tool results, codes or custom HTML.
function bind(root: ShadowRoot, extra: Dictionary = {}) {
  const region =
    '.xzPreferences,#xzServer,.head,#chatWelcome,#chatExamples,#chatFoot,#device,#audioPreferences,#taskProgress,#wakeBanner,#chatInput,#chatList .chatItem>small'
  const skip =
    'style,script,svg,code,[data-i18n-skip],#chatQuestion,#chatDraft,#chatWorkspace,#chatList .chatItem>p,#codeDigits,#officialFields,#apCallLog,#apCompanionModel,#routeSummary,#copyStatus,#taskIssue'
  const containers = '.desk,#chatPanel,#chatScroll,#chatList'
  const attributes = ['title', 'placeholder', 'aria-label']
  const labelsByNode = new WeakMap<Node, Map<string, { source: string; last: string }>>()
  function apply(node: Node, key: string, now: string, assign: (s: string) => void) {
    let map = labelsByNode.get(node)
    const prior = map?.get(key)
    const source = prior?.last === now ? prior.source : now
    const last = text(source, extra)
    if (last === source && !prior) return
    if (!map) {
      map = new Map()
      labelsByNode.set(node, map)
    }
    map.set(key, { source, last })
    if (now !== last) assign(last)
  }
  function refresh(node: Node) {
    const el = node instanceof Element ? node : node.parentElement
    if (!el || el.closest(skip)) return
    const container = node instanceof Element && el.matches(containers)
    if (!container && !el.closest(region)) return
    if (node instanceof Text) {
      if (!el.closest('textarea') && node.data.trim())
        apply(node, '', node.data, (s) => {
          node.data = s
        })
      return
    }
    for (const key of attributes) {
      const val = el.getAttribute(key)
      if (val) apply(el, key, val, (s) => el.setAttribute(key, s))
    }
    if (container) return
    for (const child of el.childNodes) refresh(child)
  }
  const update = () => {
    root.querySelector('.desk')?.setAttribute('lang', current())
    for (const node of root.querySelectorAll(region + ',' + containers)) refresh(node)
  }
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === 'childList') {
        for (const added of change.addedNodes) {
          refresh(added)
          if (added instanceof Element && added.matches('.chatItem'))
            added.querySelectorAll('small').forEach(refresh)
        }
      } else refresh(change.target)
    }
  })
  observer.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: attributes,
  })
  update()
  const off = subscribe(update)
  return () => {
    off()
    observer.disconnect()
  }
}
export const locale: ClientLocale = { current, subscribe, text, bind }
