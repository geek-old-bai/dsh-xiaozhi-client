// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { PanelContext, PanelOptions } from '../../types/ui.d.ts'
import { locale } from '../locale/view.ts'

export const switcher = `
<style>
#xzServer{width:min(350px,calc(100vw - 32px));box-sizing:border-box;margin:auto;padding:18px;border-radius:16px;border:1px solid var(--line);background:var(--paper);color:var(--fg);box-shadow:0 14px 44px var(--shadow);font-size:14px}
#xzServer::backdrop{background:var(--backdrop)}
#xzServer form{display:grid;gap:16px;padding:0;border:none;border-radius:0;box-shadow:none;background:none}
#chatXiao svg:last-child{display:block;transform:rotate(90deg)}
#xzServer h3{font-size:16px;margin:0}
#xzServer .choices{display:flex;background:var(--soft);padding:4px;border-radius:10px;gap:4px}
#xzServer .choices label{flex:1;text-align:center;cursor:pointer;padding:8px;border-radius:8px}
#xzServer .choices label:has(:checked){background:var(--paper);box-shadow:0 1px 4px var(--shadow);color:var(--accent);font-weight:600}
#xzServer .choices label:focus-within{outline:2px solid var(--accent)}
#xzServer input[type=radio]{position:absolute;opacity:0;width:1px;height:1px}
#xzServer input[type=url]{width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--line);border-radius:8px;color:inherit;background:var(--base);font:inherit;margin-top:6px}
#xzServer p{font-size:13px;line-height:1.55;margin:8px 0 0}
#xzServer footer{display:flex;justify-content:flex-end;gap:8px}
#xzServer button{background:var(--soft);border-radius:9px;padding:8px 14px}
#xzServer button[type=submit]{background:var(--primary);color:var(--on-primary)}
#xzServer [role=alert]{color:var(--danger)}
</style>
<dialog id="xzServer" aria-labelledby="xzServerHeading"><form>
  <h3 id="xzServerHeading">切换服务</h3>
  <div class="choices">
    <label><input name="service" type="radio" value="official">小智官方</label>
    <label><input name="service" type="radio" value="selfHosted">自建服务</label>
  </div>
  <div id="xzCustom" hidden>
    <label>OTA 地址<input type="url" id="xzOta" maxlength="512" autocomplete="off" spellcheck="false" placeholder="http://127.0.0.1:8003/xiaozhi/ota/"></label>
    <p>文字和语音发往自建服务。开启回执朗读时，脱敏摘要会发给该服务并写入对话历史。</p>
  </div>
  <p role="alert" hidden></p>
  <footer><button type="button">取消</button><button type="submit">保存设置</button></footer>
</form></dialog>`

export function bindServer(root: ShadowRoot, panel: PanelContext, options: PanelOptions) {
  const button = root.querySelector<HTMLButtonElement>('#chatXiao')!
  const dialog = root.querySelector<HTMLDialogElement>('#xzServer')!
  const form = dialog.querySelector('form')!
  const address = form.querySelector<HTMLInputElement>('#xzOta')!
  const custom = form.querySelector<HTMLInputElement>('[value=selfHosted]')!
  const error = form.querySelector<HTMLElement>('[role=alert]')!
  function sync() {
    form.querySelector<HTMLElement>('#xzCustom')!.hidden = !custom.checked
    address.disabled = !custom.checked
    address.required = custom.checked
    error.hidden = true
  }
  button.onclick = () => {
    const { server } = panel.snapshot()
    form.querySelector<HTMLInputElement>('[value=' + server.kind + ']')!.checked = true
    let last = ''
    try {
      last = localStorage.getItem('xiaozhi-client.server.v1.ota') ?? ''
    } catch {}
    address.value = server.kind === 'selfHosted' ? server.ota : last || 'http://127.0.0.1:8003/xiaozhi/ota/'
    sync()
    dialog.showModal()
  }
  form.onchange = sync
  form.querySelector<HTMLButtonElement>('button[type=button]')!.onclick = () => dialog.close()
  form.onsubmit = (e) => {
    e.preventDefault()
    if (
      panel.selectServer(custom.checked ? { kind: 'selfHosted', ota: address.value } : { kind: 'official' })
    )
      dialog.close()
    else {
      error.textContent = locale.text('请检查 OTA 地址。公网请使用 HTTPS，路径以 /xiaozhi/ota/ 结尾。')
      error.hidden = false
    }
  }
  panel.subscribe((s) => {
    button.disabled = s.phase !== 'idle' || s.binding === 'checking'
    if (!options.title)
      button.querySelector('span')!.textContent = s.server.kind === 'official' ? '小智官方' : '自建服务'
  })
}
