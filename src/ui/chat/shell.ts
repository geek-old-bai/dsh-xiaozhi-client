// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { face } from '../robot.ts'
import { icon } from '../icons.ts'

// Only trusted plugin templates belong in these slots. Messages are rendered with textContent.
export function chatBody(
  slots: {
    beforeTools?: string
    tools?: string
    afterVoice?: string
    beforeSend?: string
    welcome?: string
    privacy?: string
    clear?: string
  } = {},
) {
  return `<div id="chatScroll" tabindex="0" aria-label="本次消息">
    <div id="chatWelcome">
      <div class="chatSketch" aria-hidden="true">${face}</div>
      <h3 id="chatGreeting">你好，我是小智</h3><p id="chatIntro">点「语音对话」和小智说话。</p>
      ${slots.welcome ?? ''}
    </div>
    <div id="chatList" role="log" aria-label="对话消息" aria-live="polite" aria-relevant="additions text"></div>
  </div>
  <div id="chatFoot">
    ${slots.beforeTools ?? ''}
    <button id="chatActivate" hidden>激活小智设备 ${icon('chevron', 15)}</button>
    <div id="chatClearNote" hidden>${slots.clear ?? '只清空这里的消息。'}<button id="chatKeep">取消</button><button id="chatConfirmClear">清空</button></div>
    <p id="chatTask" role="status" hidden>DSH 任务进行中</p>
    <div class="chatTools">
      ${slots.tools ?? ''}
      <button id="chatVoice">${icon('voice', 17)}<span>语音对话</span></button>
      ${slots.afterVoice ?? '<button id="chatWake" hidden>点按唤醒</button>'}
      <button id="chatBreak" hidden>打断</button>
      <button id="chatEnd" hidden>断开</button>
    </div>
    <div id="draftBar"><button type="button" id="draftToggle" aria-expanded="false" aria-controls="chatForm">本机草稿 ${icon('chevron', 12)}</button></div>
    <form id="chatForm" autocomplete="off">
      <textarea id="chatInput" rows="2" maxlength="120" enterkeyhint="enter" aria-label="本机草稿，暂不能发送…" aria-describedby="chatPrivacy" placeholder="本机草稿，暂不能发送…" autocapitalize="off" spellcheck="false"></textarea>
      <div class="chatSendRow"><span id="chatCount"></span>${slots.beforeSend ?? ''}<button id="chatSend" type="submit" disabled aria-label="发给小智" data-expanded="false"><span>发给小智</span>${icon('send', 16)}</button></div>
    </form>
    <p id="chatReceipts" role="status" hidden><span>DSH 未读回执</span> <b></b> · <span>可说“请读取下一条未读任务回执”。</span></p>
    <p id="chatHint" role="status"></p>
    <p id="chatPrivacy">${slots.privacy ?? '语音发往小智官方，草稿仅留在本机。'}</p>
  </div>`
}
