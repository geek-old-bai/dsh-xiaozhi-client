// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { XiaozhiService } from '../../service.ts'
import type { ModelId, Progress } from '../../audio/catalog.ts'

const downloadIcon =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>'
export const modelControls = `<section class="ap-models" id="apModels" aria-label="离线模型">
 <div class="ap-model-heading"><h3>离线模型</h3><span>首次开麦自动下载，官方源不可用时切换至 ModelScope。</span></div>
 <div class="ap-grid" id="apModelGrid"></div>
</section>`

export function attachModelControls(root: ShadowRoot, core: XiaozhiService, signal: AbortSignal) {
  const box = root.querySelector<HTMLElement>('#apModels')!
  const grid = root.querySelector<HTMLElement>('#apModelGrid')!
  const note = root.querySelector<HTMLElement>('#apNote')!
  const api = core.models
  let testing = false
  if (!api) {
    box.hidden = true
    return { refresh() {}, test(_on: boolean) {}, progress(_p: Progress) {} }
  }
  const items = api.list().map(({ id, label, size }) => {
    const row = document.createElement('div')
    row.className = 'ap-model'
    row.dataset.model = id
    row.innerHTML =
      '<div><strong></strong><span role="status"></span><progress max="100" hidden></progress></div><button type="button"></button>'
    const status = row.querySelector('span')!
    const bar = row.querySelector('progress')!
    const button = row.querySelector('button')!
    row.querySelector('strong')!.textContent = label
    button.id =
      id === 'silero'
        ? 'apDownloadSilero'
        : id === 'zipformer'
          ? 'apDownloadZipformer'
          : id === 'speaker'
            ? 'apDownloadSpeaker'
            : 'apDownloadStream'
    bar.setAttribute('aria-label', label + ' 下载进度')
    grid.append(row)
    let op: AbortController | undefined
    let version = 0
    let ready = false
    let state: 'check' | 'absent' | 'busy' | 'auto' | 'installed' | 'error' = 'check'
    function display(next: typeof state, text: string) {
      state = next
      row.dataset.status = next
      const action =
        state === 'auto'
          ? '准备中'
          : state === 'busy'
            ? '取消'
            : state === 'error'
              ? '重试'
              : state === 'installed'
                ? '移除'
                : '下载'
      button.innerHTML = (action === '下载' ? downloadIcon : '') + action
      button.setAttribute('aria-label', action + ' ' + label)
      button.title =
        action === '移除'
          ? '只移除本机模型文件，下次使用时会重新下载'
          : state === 'auto'
            ? '点「停止测试」即可取消'
            : action + ' ' + label
      button.disabled = state === 'check' || (testing && state !== 'busy')
      status.textContent = (next === 'absent' ? (size / 1e6).toFixed(1) + ' MB · ' : '') + text
      bar.hidden = state !== 'busy' && state !== 'auto'
    }
    display('check', '正在检查')
    const error = (e: unknown) => {
      display('error', '下载未完成')
      note.textContent = core.message(e) ?? '请检查网络和模型缓存后重试。'
    }
    async function refresh() {
      if (op || signal.aborted) return
      const stamp = ++version
      try {
        const installed = await api.ready(id, signal)
        if (stamp !== version || signal.aborted) return
        ready = installed
        display(ready ? 'installed' : 'absent', ready ? '已下载 · 已校验' : '未下载')
      } catch (e) {
        if (!signal.aborted && stamp === version) error(e)
      }
    }
    function report(p: Progress, auto = false) {
      if (p.id !== id || signal.aborted || (auto && (!testing || op))) return
      if (auto) version++
      if (p.phase === 'ready') {
        ready = true
        display('installed', '已下载 · 已校验')
        return
      }
      const percent = Math.min(100, Math.floor((p.loaded / p.size) * 100))
      bar.value = percent
      display(
        auto ? 'auto' : 'busy',
        (p.source ? p.source + ' · ' : '') +
          (p.phase === 'checking'
            ? '正在检查'
            : p.phase === 'downloading'
              ? Math.min(99, percent) + '%'
              : '正在校验'),
      )
    }
    async function act(target: ModelId) {
      if (op) {
        op.abort()
        return
      }
      if (testing || signal.aborted) return
      version++
      const request = (op = new AbortController())
      const scope = AbortSignal.any([signal, request.signal])
      const removing = ready
      bar.value = 0
      display(removing ? 'check' : 'busy', removing ? '正在移除' : '正在检查')
      try {
        if (removing) await api.remove(target, scope)
        else await api.download(target, scope, report)
        if (!scope.aborted)
          note.textContent =
            label + (removing ? ' 已移除，下次使用时会重新下载。' : ' 下载完成，已在本机校验。')
      } catch (e) {
        if (signal.aborted) return
        if (!request.signal.aborted) {
          error(e)
          return
        }
        note.textContent = label + ' 已取消下载。'
      } finally {
        op = undefined
      }
      await refresh()
    }
    button.onclick = () => void act(id)
    return {
      refresh,
      report,
      lock: () => {
        button.disabled = state === 'check' || (testing && state !== 'busy')
      },
    }
  })
  const refresh = () => {
    for (const item of items) void item.refresh()
  }
  return {
    refresh,
    progress(p: Progress) {
      for (const item of items) item.report(p, true)
    },
    test(on: boolean) {
      testing = on
      for (const item of items) item.lock()
      if (!on) refresh()
    },
  }
}
