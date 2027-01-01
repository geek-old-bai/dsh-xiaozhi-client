// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { PanelContext } from '../../types/ui.d.ts'
import type { XiaozhiService } from '../service.ts'
import { followFocus, running } from '../reports/client.ts'
import { indexURL, repository } from '../updates/catalog.ts'
import styles from './updates.css'

export const updatePane = `<section id="updatesPane" aria-labelledby="updatesTab" hidden>
  <style>${styles}</style>
  <div class="trace">
    <div class="line"><strong>小智客户端</strong><button id="updateCheck">检查更新</button></div>
    <dl><dt>当前版本</dt><dd id="updateCurrent"></dd><dt>最新版本</dt><dd id="updateLatest"></dd></dl>
    <p role="status" id="updateStatus"></p>
    <a id="updateNotes" target="_blank" rel="noreferrer noopener" hidden>查看更新内容</a>
    <button id="updateGit" hidden>复制 Git 安装地址</button>
  </div>
  <label><input id="updateAuto" type="checkbox">每天自动检查更新</label>
  <p class="fine">仅从 GitHub 读取公开版本索引，不自动安装。</p>
  <div class="updateGuide">
    <strong>DSH 插件索引</strong>
    <p class="fine">启用「自定义插件索引」，在「插件 → 发现」添加索引源。仅支持固定提交的同源 Git 版本直接更新。</p>
    <div class="updateActions">
      <button id="updateCopy">复制索引地址</button>
      <button id="updateGo">打开插件管理</button>
    </div>
    <p id="updateBusy" class="fine" hidden>通话或任务进行中，请在结束后更新。</p>
    <input id="updateURL" readonly aria-label="DSH 插件索引" hidden>
    <p id="updateFeedback" role="status" class="fine"></p>
  </div>
</section>`

export function bindUpdates(root: ShadowRoot, panel: PanelContext, core: XiaozhiService) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!
  const { signal } = panel
  const { updates } = core
  const check = el<HTMLButtonElement>('updateCheck'),
    auto = el<HTMLInputElement>('updateAuto')
  const go = el<HTMLButtonElement>('updateGo'),
    notes = el<HTMLAnchorElement>('updateNotes')
  const url = el<HTMLInputElement>('updateURL')
  const feedback = el('updateFeedback')
  const git = el<HTMLButtonElement>('updateGit')
  el('updateCurrent').textContent = core.version
  const off = updates.subscribe((s) => {
    for (const id of ['connection', 'updatesTab']) el(id).toggleAttribute('data-new-version', s.newer)
    el('connection').title = s.newer ? '有新版本' : '设备激活与连接自检'
    auto.checked = s.enabled
    check.disabled = s.checking
    el('updateLatest').textContent = s.latest?.version ?? '—'
    el('updateStatus').textContent = s.checking
      ? '正在检查更新…'
      : s.failed
        ? '检查失败，请稍后重试。'
        : s.newer
          ? '有新版本'
          : s.latest
            ? '暂无更新'
            : '尚未查询'
    notes.hidden = !s.newer
    git.hidden = !s.newer
    if (s.newer && s.latest) {
      const commit = s.latest.commit
      notes.href = repository + '/blob/' + commit + '/CHANGELOG.md'
      git.onclick = () => void copy('git+' + repository + '.git#' + commit, '复制 Git 安装地址')
    } else {
      notes.removeAttribute('href')
      git.onclick = null
    }
  })
  signal.addEventListener('abort', off, { once: true })
  check.onclick = () => void updates.check()
  auto.onchange = () => updates.enable(auto.checked)
  el('updateCopy').onclick = () => void copy(indexURL, 'DSH 插件索引')
  async function copy(value: string, label: string) {
    feedback.textContent = ''
    url.hidden = true
    try {
      await navigator.clipboard.writeText(value)
      if (!signal.aborted) feedback.textContent = '已复制'
    } catch {
      if (signal.aborted) return
      url.setAttribute('aria-label', label)
      url.value = value
      url.hidden = false
      url.select()
    }
  }
  const busy = () => panel.snapshot().phase !== 'idle' || running()
  function guard() {
    if (signal.aborted) return
    go.disabled = busy()
    el('updateBusy').hidden = !go.disabled
  }
  go.hidden = !updates.openPlugins
  panel.subscribe(guard)
  followFocus(guard, signal)
  go.onclick = () => {
    if (signal.aborted || busy()) return
    try {
      updates.openPlugins?.()
      el<HTMLDialogElement>('device').close()
    } catch {
      feedback.textContent = '请从 DSH 侧栏打开插件管理。'
    }
  }
}
