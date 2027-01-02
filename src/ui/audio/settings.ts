// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { AudioSettings, AppliedAudio, XiaozhiService } from '../../service.ts'
import type { KokoroStatus } from '../../voice-contract.ts'
import { isCallDesktop } from '../../window-contract.ts'
import { attachModelControls, modelControls } from './model-controls.ts'
import { icon } from '../icons.ts'
import { attachVoicePreview } from './preview.ts'
import { wakeHint } from './wake-hint.ts'
import style from './settings.css'

export const audioEntry = `<button id="voiceSettings" title="语音设置" aria-label="语音设置" aria-haspopup="dialog">
 <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" aria-hidden="true"><path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg>
 <span>语音设置</span></button>`

export const audioBanner = `<div id="wakeBanner" role="status" aria-live="polite" hidden></div>`
export const audioDialog = `<style>${style}</style>
<dialog id="audioPreferences" aria-labelledby="audioHeading">
 <div class="ap-title line"><h2 id="audioHeading">语音设置</h2><button id="apClose" aria-label="关闭语音设置">${icon('close')}</button></div>
 <p class="ap-lead">保存后下次开麦生效。</p>
 <div class="device-modes" id="apNav" role="group" aria-label="语音设置">
  <button type="button" aria-controls="apInputPage">收音与回声</button>
  <button type="button" aria-controls="apWakePage">唤醒与声纹</button>
  <button type="button" aria-controls="apModelPage">朗读与模型</button>
 </div>
 <div id="apInputPage"> <div class="ap-grid">
  <section>
   <h3>说话检测 <small>VAD</small></h3>
   <label for="apVad">检测模型</label>
   <select id="apVad"><option value="silero">Silero VAD v6.3 · 离线</option><option value="adaptive">自适应能量检测</option><option value="webrtc">WebRTC VAD · 本机 WASM</option></select>
   <div id="apModeBox" hidden>
    <label for="apMode">过滤强度</label>
    <select id="apMode"><option value="0">0 · 宽松</option><option value="1">1 · 轻度</option><option value="2">2 · 标准</option><option value="3">3 · 严格</option></select>
   </div>
   <div id="apProfileBox">
    <label for="apProfile">人声过滤</label>
    <select id="apProfile"><option value="strict">严格 · 优先过滤环境声</option><option value="balanced">均衡 · 适合日常对话</option><option value="fast">灵敏 · 轻声或短口令</option></select>
   </div>
   <div id="apEnergyBox" hidden>
   <label for="apSensitivity">灵敏度 <output id="apSensitivityOut"></output></label>
   <input id="apSensitivity" type="range" min="0" max="100" step="1">
   <label for="apOnset">说多久算开口 <output id="apOnsetOut"></output></label>
   <input id="apOnset" type="range" min="60" max="240" step="20">
   </div>
   <label for="apEnd">停顿多久算说完</label>
   <select id="apEnd"><option value="0">按对话自动调整</option><option value="240">240 毫秒</option><option value="400">400 毫秒</option><option value="660">660 毫秒</option><option value="900">900 毫秒</option><option value="1200">1.2 秒</option></select>
  </section>
  <section>
   <h3>麦克风处理 <small>本机音轨</small></h3>
   <label for="apEcho">回声消除 · AEC</label>
   <select id="apEcho"><option value="aec3">WebRTC AEC3 · 小智播放参考</option><option value="prefer">系统回声消除 · 尽量开启</option><option value="require">必须开启，否则不收音</option><option value="off">请求关闭</option></select>
   <label class="ap-check"><input id="apNoise" type="checkbox">降低背景噪声</label>
   <label class="ap-check"><input id="apGain" type="checkbox">自动调节音量</label>
   <label class="ap-check" id="apDuckBox"><input id="apDuck" type="checkbox">插话时降低小智音量</label>
   <div id="apCuaBox">
     <label class="ap-check"><input id="apCua" type="checkbox">切换窗口或最小化时保留通话</label>
     <p>已接通后可在后台收音和插话。锁屏或休眠时关麦。无法核实桌面状态时暂停收音。</p>
   </div>
   <p id="apActual">测试收音可查看麦克风处理状态。</p>
  </section>
 </div>
</div>
 <div id="apWakePage" hidden> <section class="ap-wake">
   <h3>唤醒与应答 <small>仅在开麦后运行</small></h3>
   <div class="ap-row">
    <label for="apWake">唤醒模型
     <select id="apWake"><option value="sherpa">Sherpa-ONNX · 中文 Zipformer</option><option value="off">关闭，开麦后直接说</option><option value="windows">Windows 普通话 · 指定短语</option><option value="template">本机短语模板 · MFCC / DTW</option></select></label>
    <label id="apPhraseBox" for="apWord">唤醒词 · 3 至 8 个汉字
     <input id="apWord" type="text" maxlength="8" spellcheck="false" autocomplete="off" placeholder="你好小智"></label>
   </div>
   <p id="apWakeNote">每次都由你点按钮开麦。</p>
   <label class="ap-check" id="apConnectBox"><input id="apConnectChime" type="checkbox">小智通话接通时响一声</label>
   <div class="ap-row" id="apChimeBox" hidden>
    <label class="ap-check" id="apOfficialBox"><input id="apOfficialWake" type="checkbox">官方唤醒 · 只发唤醒词文字</label>
    <label class="ap-check"><input id="apChime" type="checkbox">本机唤醒或官方未回应时播放提示音</label>
    <label class="ap-check" id="apStandbyBox"><input id="apStandby" type="checkbox">自动回到待唤醒时播放语音提示</label>
   </div>
   <div id="apTune" class="ap-row" hidden>
    <div id="apKwsBox"><label for="apKwsThreshold">唤醒门槛 · 越高越严格 <output id="apKwsThresholdOut"></output></label>
    <input type="range" id="apKwsThreshold" min="15" max="85"></div>
    <div id="apLegacyBox"><label for="apThreshold">匹配门槛 <output id="apThresholdOut"></output></label>
    <input type="range" id="apThreshold" min="60" max="98"></div>
    <div><label for="apHold">安静后重新待唤醒 <output id="apHoldOut"></output></label>
    <input type="range" id="apHold" min="5" max="60"></div>
   </div>
   <div id="apTraining" hidden>
    <p>录入时单独说一次唤醒词。保存后只在本机内存保留特征，重启后需重新录入。删除立即生效。不能用来验证身份。</p>
    <div class="ap-training-row"><button id="apLearn">录入我的短语</button><button id="apForget">删除模板</button><span id="apLearned"></span></div>
   </div>
 </section>
 <section class="ap-wake" id="apVoiceSection">
  <h3>声纹与防打扰 <small>只发送我的声音</small></h3>
  <label for="apVoiceprint">说话人过滤
   <select id="apVoiceprint"><option value="off">关闭</option><option value="owner">仅发送已录入说话人</option></select></label>
  <div id="apVoiceBox" hidden>
   <label for="apVoiceprintThreshold">匹配门槛 · 越高越严格 <output id="apVoiceprintThresholdOut"></output></label>
   <input type="range" id="apVoiceprintThreshold" min="0.3" max="0.95" step="0.05">
   <p>声纹在本机核对。未通过的语音不会送去识别、传给小智或触发任务。核对前不会压低播报音量。插话门槛最低为 0.50，短句会更严格。匹配分数不能证明身份。</p>
   <p id="apVoiceNote" role="status" aria-live="polite">录入 3 段不同内容的话（每段 2 至 5 秒），或点「测试声纹」查看本次得分。</p>
   <div class="ap-training-row">
    <button type="button" id="apVoiceEnroll">录入我的声纹</button>
    <button type="button" id="apVoiceTest">测试声纹</button>
    <button type="button" id="apVoiceForget">删除声纹</button>
    <span id="apVoiceState"></span>
   </div>
  </div>
 </section></div>
 <div id="apModelPage" hidden> <section class="ap-wake" id="apLocalVoiceSection">
  <h3>本机朗读 · TTS <small>可选离线引擎</small></h3>
  <label for="apLocalVoice">本机朗读引擎</label>
  <select id="apLocalVoice"><option value="system">Windows 系统语音</option><option value="kokoro">Kokoro v1.1-zh · 本机 CPU（fp32）</option></select>
  <p>本机朗读引擎不改变小智官方的声音。Kokoro 模型可点击下方按钮下载，归档约 365 MB，解包约 407 MiB，24 kHz，首次加载约 2 至 3 秒，CPU 合成速度取决于机器。</p>
  <div class="ap-training-row">
   <button type="button" id="apKokoroDownload">下载 Kokoro 模型</button>
   <span id="apKokoroState" role="status">正在检查…</span>
  </div>
  <div class="ap-training-row"><button type="button" id="apTryVoice">试听</button><span role="status" id="apTryState"></span></div>
  <p>试听使用当前选择的引擎，无需保存。模型保存在本机。</p>
 </section>
 ${modelControls}</div>
 <details id="apCallEvents" class="ap-wake">
  <summary>小智通话记录 · 仅限本机</summary>
  <p>仅记录最近 12 次状态变化的时间和原因，不保存对话、录音或应用名称。</p>
  <ol id="apCallLog"></ol>
  <button type="button" id="apClearCalls">清空记录</button>
 </details>
 <div class="ap-bottom">
 <div class="ap-test"><button id="apPreview">${icon('mic', 16)}<span>测试收音</span></button>
  <div><meter id="apMeter" min="0" max="1" value="0" aria-label="麦克风音量"></meter><p id="apNote" role="status">测试最多 15 秒，仅在本机处理。</p></div></div>
 <div class="ap-actions"><button id="apRestore">恢复默认</button><button id="apCancel">取消</button><button id="apSave">保存设置</button></div>
 </div>
</dialog>`

function describe(applied: AppliedAudio) {
  const result = (v: boolean | string | undefined) =>
    v === true || v === 'all' ? '开' : v === false ? '关' : v === 'remote-only' ? '仅远端' : '未报告'
  return (
    (applied.referenceEcho ? 'AEC3 已启用' : '音轨回声消除 ' + result(applied.echoCancellation)) +
    ' · 降噪 ' +
    result(applied.noiseSuppression) +
    ' · 自动增益 ' +
    result(applied.autoGainControl)
  )
}

export function attachAudioSettings(
  root: ShadowRoot,
  core: XiaozhiService,
  signal: AbortSignal,
  quiet: () => void,
) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!
  const field = (key: string) => el<HTMLInputElement>('ap' + key)
  const button = (key: string) => el<HTMLButtonElement>('ap' + key)
  const dialog = el<HTMLDialogElement>('audioPreferences')
  if (/^Mac/i.test(navigator.platform)) {
    const windowsWake = dialog.querySelector<HTMLOptionElement>('#apWake option[value="windows"]')
    if (windowsWake) windowsWake.hidden = windowsWake.disabled = true
  }
  const banner = el('wakeBanner')
  const note = el('apNote')
  const voiceNote = (text: string) => {
    el('apVoiceNote').textContent = text
  }
  const models = attachModelControls(root, core, signal)
  const meter = el<HTMLMeterElement>('apMeter')
  const desk = root.querySelector<HTMLElement>('.desk')!
  const empty = '测试最多 15 秒，仅在本机处理。'
  let test: AbortController | undefined
  let enrolling = false
  let draft: ReturnType<XiaozhiService['learn']> | undefined
  const discard = () => {
    draft?.clear()
    draft = undefined
  }
  let timer = 0
  let savedTimer = 0
  let kokoroTimer = 0
  const message = (e: unknown) => core.message(e) ?? '请检查语音设置或麦克风权限。'
  let original = core.defaults
  function display(value: AudioSettings) {
    original = value
    for (const [key, v] of Object.entries({
      Vad: value.vad,
      Profile: value.profile,
      KwsThreshold: value.kwsThreshold,
      Mode: value.mode,
      Sensitivity: value.sensitivity,
      Onset: value.onsetMs,
      End: value.endMs,
      Echo: value.echo,
      Wake: value.wake,
      Word: value.word,
      Threshold: value.threshold,
      Hold: value.awakeSeconds,
      Voiceprint: value.voiceprint,
      VoiceprintThreshold: value.voiceprintThreshold,
      LocalVoice: value.localVoice,
    })) {
      const input = field(key)
      if (
        key === 'End' &&
        input instanceof HTMLSelectElement &&
        !Array.from(input.options).some((o) => o.value === String(v))
      )
        input.add(new Option(v + ' 毫秒', String(v)))
      input.value = String(v)
    }
    field('Duck').checked = value.duck
    el('apCuaBox').hidden = !isCallDesktop()
    field('Cua').checked = !!value.cuaContinue
    field('Noise').checked = value.noiseSuppression
    field('Gain').checked = value.autoGainControl
    el('apConnectBox').hidden = typeof core.defaults.connectChime !== 'boolean'
    field('ConnectChime').checked = value.connectChime !== false
    field('Chime').checked = value.wakeChime
    el('apStandbyBox').hidden = typeof core.defaults.standbyReply !== 'boolean'
    field('Standby').checked = value.standbyReply !== false
    el('apOfficialBox').hidden = typeof core.defaults.officialWake !== 'boolean'
    field('OfficialWake').checked = !!value.officialWake
    void showVoiceState()
    refresh()
  }
  function read(): AudioSettings {
    const num = (s: string) => Number(field(s).value)
    const value = (s: string) => field(s).value
    return {
      ...original,
      vad: value('Vad') as AudioSettings['vad'],
      profile: value('Profile') as AudioSettings['profile'],
      duck: field('Duck').checked,
      ...(typeof core.defaults.cuaContinue === 'boolean' ? { cuaContinue: field('Cua').checked } : {}),
      kwsThreshold: num('KwsThreshold'),
      mode: num('Mode') as AudioSettings['mode'],
      sensitivity: num('Sensitivity'),
      onsetMs: num('Onset'),
      endMs: num('End'),
      echo: value('Echo') as AudioSettings['echo'],
      noiseSuppression: field('Noise').checked,
      autoGainControl: field('Gain').checked,
      wake: value('Wake') as AudioSettings['wake'],
      connectChime: field('ConnectChime').checked,
      wakeChime: field('Chime').checked,
      standbyReply: field('Standby').checked,
      ...(typeof core.defaults.officialWake === 'boolean'
        ? { officialWake: field('OfficialWake').checked }
        : {}),
      word: value('Wake') === 'off' ? core.defaults.word : value('Word').trim(),
      threshold: num('Threshold'),
      awakeSeconds: num('Hold'),
      voiceprint: value('Voiceprint') as AudioSettings['voiceprint'],
      voiceprintThreshold: num('VoiceprintThreshold'),
      localVoice: value('LocalVoice') as AudioSettings['localVoice'],
    }
  }
  function renderKokoro(status?: KokoroStatus) {
    const download = button('KokoroDownload')
    const state = el('apKokoroState')
    if (!status) {
      download.disabled = true
      state.textContent = '无法查询状态'
      return
    }
    download.disabled = status.installing || status.installed
    if (status.installed) {
      download.textContent = 'Kokoro 已安装'
      state.textContent = '已校验 · fp32 · 24000 Hz'
      return
    }
    if (status.installing) {
      const percent =
        status.phase === 'downloading' && status.size > 0
          ? Math.min(99, Math.floor((100 * status.loaded) / status.size))
          : undefined
      download.textContent = '下载中…'
      state.textContent =
        status.phase === 'downloading'
          ? (status.source ? status.source + ' · ' : '') + '正在下载 ' + (percent ?? 0) + '%'
          : status.phase === 'extracting'
            ? '正在解包模型，请稍候…'
            : status.phase === 'verifying'
              ? '正在校验模型…'
              : '正在准备下载…'
      return
    }
    download.textContent = status.phase === 'error' ? '重试下载' : '下载 Kokoro 模型'
    state.textContent = status.phase === 'error' && status.error ? status.error : '未下载 · 约 365 MB'
  }
  async function refreshKokoro() {
    window.clearTimeout(kokoroTimer)
    if (!dialog.open || signal.aborted) return
    try {
      const reply = await core.speech({ op: 'kokoro-info' }, signal)
      if (!dialog.open || signal.aborted) return
      renderKokoro(reply.ok ? reply.kokoro : undefined)
      if (reply.ok && reply.kokoro?.installing)
        kokoroTimer = window.setTimeout(() => void refreshKokoro(), 700)
    } catch {
      if (dialog.open && !signal.aborted) renderKokoro(undefined)
    }
  }
  function refresh() {
    const cfg = read()
    for (const [key, unit] of [
      ['Sensitivity', ''],
      ['Onset', ' 毫秒'],
      ['Threshold', '%'],
      ['Hold', ' 秒'],
    ])
      el('ap' + key + 'Out').textContent = field(key).value + unit
    el('apKwsThresholdOut').textContent = (cfg.kwsThreshold / 100).toFixed(2)
    el('apProfileBox').hidden = cfg.vad !== 'silero'
    el('apVoiceBox').hidden = cfg.voiceprint !== 'owner'
    el('apVoiceprintThresholdOut').textContent = cfg.voiceprintThreshold.toFixed(2)
    el('apEnergyBox').hidden = cfg.vad === 'silero'
    el('apKwsBox').hidden = cfg.wake !== 'sherpa'
    el('apLegacyBox').hidden = cfg.wake === 'sherpa'
    el('apDuckBox').hidden = cfg.voiceprint === 'owner' || (cfg.vad !== 'silero' && cfg.wake !== 'sherpa')
    el('apModeBox').hidden = cfg.vad !== 'webrtc'
    el('apPhraseBox').hidden = el('apTune').hidden = cfg.wake === 'off'
    el('apChimeBox').hidden = cfg.wake === 'off'
    el('apTraining').hidden = cfg.wake !== 'template'
    el('apLearned').textContent =
      draft?.word === cfg.word
        ? '待保存'
        : core.templateWord() === cfg.word && cfg.word
          ? '已录入'
          : '尚未录入'
    button('Forget').disabled = !core.templateWord() && !draft
    el('apWakeNote').textContent =
      cfg.wake === 'off'
        ? '每次都由你点按钮开麦。打开设置会停止当前收音。'
        : cfg.officialWake
          ? '仅在官方通话中发送唤醒词文字，不上传唤醒录音。' +
            (cfg.wakeChime ? '约 2 秒未收到声音会响一声。' : '') +
            '看到“已唤醒”就可以说任务。'
          : '单独说唤醒词，看到“已唤醒”再说任务。仅本机检测，不发送唤醒词文字或录音。'
  }
  async function showVoiceState() {
    let count = 0
    try {
      const owner = await core.voiceprint.owner()
      count = owner?.embeddings.length ?? 0
    } catch {}
    el('apVoiceState').textContent = count ? '已录入 · ' + count + ' 段' : '尚未录入'
    button('VoiceForget').disabled = !count || !!test
  }
  function stop(text?: string) {
    window.clearTimeout(timer)
    test?.abort()
    test = undefined
    if (signal.aborted) return
    models.test(false)
    meter.value = 0
    el('apPreview').querySelector('span')!.textContent = '测试收音'
    button('Learn').textContent = '录入我的短语'
    button('VoiceEnroll').textContent = '录入我的声纹'
    button('VoiceTest').textContent = '测试声纹'
    void showVoiceState()
    if (text) note.textContent = text
    refresh()
  }
  async function recordVoice(purpose: 'enroll' | 'test') {
    // Voiceprint guidance belongs next to the voiceprint buttons, not in the
    // bottom "测试收音" note.
    const note = {
      set textContent(value: string) {
        voiceNote(value)
      },
    }
    const target = purpose === 'enroll' ? 3 : 1
    if (enrolling) {
      test?.abort()
      return
    }
    if (test) {
      stop()
      voiceNote('请先结束当前测试，再录入声纹。')
      return
    }
    if (purpose === 'test' && !(await core.voiceprint.owner().catch(() => undefined))) {
      note.textContent = '请先录入我的声纹，再测试得分。'
      return
    }
    const cfg = read()
    const session = new AbortController()
    test = session
    const clips: Int16Array[] = []
    const live = () => test === session && !session.signal.aborted && dialog.open && !signal.aborted
    enrolling = true
    models.test(true)
    button('VoiceEnroll').textContent = '停止录入'
    button('VoiceTest').textContent = '停止测试'
    note.textContent = '正在准备声纹模型…'
    const finished = new Promise<void>((resolve) => {
      if (session.signal.aborted) resolve()
      else session.signal.addEventListener('abort', () => resolve(), { once: true })
    })
    timer = window.setTimeout(() => {
      if (live()) session.abort()
    }, 180000)
    let setupError: unknown
    try {
      await core.openVoice(
        session.signal,
        {
          preparing(text) {
            if (live()) note.textContent = text + ' · 麦克风已关闭'
          },
          modelProgress(p) {
            if (live()) models.progress(p)
          },
          lost(reason) {
            if (live()) {
              note.textContent = reason ?? '没有取得麦克风。'
              session.abort()
            }
          },
          start() {
            if (live())
              note.textContent =
                '请用正常语速说一句话（2 至 5 秒）。' +
                (purpose === 'enroll' ? '已录 ' + clips.length + '/3 段' : '')
          },
          noise() {
            if (live()) note.textContent = '声音太短，请再说一次（2 至 5 秒）。'
          },
          utterance(clip) {
            try {
              if (!live()) return
              if (clip.length < 12800) {
                note.textContent = '太短了，请说完整的一句话（2 至 5 秒）。'
                return
              }
              clips.push(clip.slice())
              if (clips.length >= target) session.abort()
              else note.textContent = '已录 ' + clips.length + '/' + target + ' 段，继续说话…'
            } finally {
              clip.fill(0)
            }
          },
        },
        {
          settings: { ...cfg, wake: 'off', endMs: 380, voiceprint: 'off' },
          level: (v) => {
            if (live()) meter.value = v
          },
        },
      )
      if (live())
        note.textContent =
          purpose === 'enroll'
            ? '请用正常语速说一句话（2 至 5 秒），共录 3 段。'
            : '请用正常语速说一句话（2 至 5 秒），测试声纹得分。'
      await finished
    } catch (error) {
      setupError = error
    }
    window.clearTimeout(timer)
    enrolling = false
    if (test === session) test = undefined
    models.test(false)
    meter.value = 0
    el('apPreview').querySelector('span')!.textContent = '测试收音'
    button('VoiceEnroll').textContent = '录入我的声纹'
    button('VoiceTest').textContent = '测试声纹'
    refresh()
    if (setupError && !(setupError instanceof DOMException && setupError.name === 'AbortError')) {
      note.textContent = message(setupError)
      for (const clip of clips) clip.fill(0)
      void showVoiceState()
      return
    }
    if (signal.aborted || !dialog.open) {
      for (const clip of clips) clip.fill(0)
      return
    }
    if (clips.length !== target) {
      for (const clip of clips) clip.fill(0)
      note.textContent = clips.length
        ? '还有声音没录完。这次没有保存，准备好后可以重新录 3 段。'
        : '没有录到语音，请再试一次。'
      void showVoiceState()
      return
    }
    try {
      if (purpose === 'enroll') {
        note.textContent = '正在本机提取声纹…'
        await core.voiceprint.enroll('我', clips, signal)
        note.textContent = '声纹已录入（' + clips.length + ' 段）。选择“仅发送已录入说话人”并保存后生效。'
      } else {
        note.textContent = '正在本机匹配声纹…'
        const score = await core.voiceprint.score(clips, signal)
        const limit = read().voiceprintThreshold
        note.textContent =
          '声纹得分 ' +
          score.toFixed(3) +
          ' · 当前门槛 ' +
          limit.toFixed(2) +
          (score >= limit
            ? ' · 会通过'
            : ' · 这次没听清。请靠近一点，用平常的声音再试。若一直未通过，可以在安静处重新录入 3 段。')
      }
    } catch (error) {
      note.textContent = message(error)
    } finally {
      for (const clip of clips) clip.fill(0)
    }
    void showVoiceState()
  }
  async function preview(learn = false) {
    if (test) {
      stop('测试已结束，麦克风已关闭。')
      return
    }
    const cfg = read()
    const session = (test = new AbortController())
    models.test(true)
    const live = () => test === session && !session.signal.aborted && dialog.open && !signal.aborted
    const testCfg: AudioSettings = learn ? { ...cfg, wake: 'off', endMs: 380 } : cfg
    note.textContent =
      cfg.vad === 'silero' || cfg.wake === 'sherpa' || cfg.echo === 'aec3'
        ? '正在加载离线语音模型…'
        : '正在准备本机麦克风…'
    timer = window.setTimeout(() => stop('语音准备超时，请检查下载和录音权限。'), 160000)
    el('apPreview').querySelector('span')!.textContent = '停止测试'
    if (learn) button('Learn').textContent = '停止录入'
    try {
      const gate = await core.openVoice(
        session.signal,
        {
          preparing(text) {
            if (live()) note.textContent = text + ' · 麦克风已关闭'
          },
          modelProgress(p) {
            if (live()) models.progress(p)
          },
          start() {
            if (live()) note.textContent = learn ? '正在录入短语…' : '检测到说话声。'
          },
          maxFrames: 210,
          noise() {
            if (live()) note.textContent = '声音太短，请再试一次。'
          },
          lost(reason) {
            if (live()) stop(reason ?? '没有取得麦克风。')
          },
          feedback(value) {
            if (live()) note.textContent = '等待唤醒 · ' + wakeHint(cfg.word, value)
          },
          wake(phase) {
            if (live())
              note.textContent =
                phase === 'open'
                  ? '已唤醒，可以继续说话。'
                  : phase === 'checking'
                    ? '正在本机匹配…'
                    : '等待唤醒，请单独说“' + cfg.word + '”。'
          },
          utterance(clip) {
            try {
              if (!live()) return
              if (learn) {
                if (clip.length >= 210 * 320) return stop('短语过长，请单独说一次唤醒词。')
                const next = core.learn(cfg, clip)
                discard()
                draft = next
                stop('短语特征已录入，可以测试唤醒。保存后生效。')
              } else note.textContent = '检测到一段语音，未发送。'
            } catch (error) {
              stop(message(error))
            } finally {
              clip.fill(0)
            }
          },
        },
        {
          settings: testCfg,
          draft,
          level: (value) => {
            if (live()) meter.value = value
          },
        },
      )
      if (!live()) return
      models.refresh()
      window.clearTimeout(timer)
      timer = window.setTimeout(() => stop('测试已结束，麦克风已关闭。'), 15000)
      note.textContent = learn
        ? '请单独说一次“' + cfg.word + '”。'
        : gate.state === 'armed'
          ? '等待唤醒，请单独说“' + cfg.word + '”。'
          : '请说一句话，音频不会发送给小智。'
    } catch (error) {
      if (live()) stop(message(error))
    }
  }
  core.observe(({ active, wake, word, applied, vad, feedback, wakeReply }) => {
    if (applied) el('apActual').textContent = describe(applied)
    if (test) return
    window.clearTimeout(savedTimer)
    desk.dataset.wake = active ? wake : 'off'
    desk.dataset.vad = vad
    banner.hidden = !active || wake === 'off'
    banner.textContent =
      !active || wake === 'off'
        ? ''
        : wake === 'armed'
          ? '本机待唤醒 · ' + wakeHint(word, feedback)
          : wake === 'checking'
            ? '正在本机匹配唤醒词…'
            : wakeReply === 'voiced'
              ? '小智已语音回应 · 请说下一句'
              : wakeReply === 'fallback'
                ? '暂未收到小智的声音 · 本机已唤醒，请直接说任务'
                : '已唤醒 · 请说下一句'
  }, signal)
  const history = el<HTMLDetailsElement>('apCallEvents')
  history.hidden = !core.callHistory
  const showCalls = () => {
    if (!core.callHistory) return
    const rows = core.callHistory.recent()
    const list = el('apCallLog')
    list.replaceChildren(
      ...rows.map(({ at, detail }) => {
        const item = document.createElement('li')
        item.textContent = new Date(at).toLocaleString('zh-CN', { hour12: false }) + ' · ' + detail
        return item
      }),
    )
    if (!rows.length) list.textContent = '暂无记录'
    button('ClearCalls').disabled = !rows.length
  }
  history.ontoggle = () => {
    if (history.open) showCalls()
  }
  button('ClearCalls').onclick = () => {
    core.callHistory?.clear()
    showCalls()
  }
  const stopPreview = attachVoicePreview(dialog, core, signal)
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('#apNav button'))
  function selectPage(selected: HTMLButtonElement) {
    stopPreview()
    if (test) stop()
    for (const tab of tabs) {
      tab.setAttribute('aria-pressed', String(tab === selected))
      root.querySelector<HTMLElement>('#' + tab.getAttribute('aria-controls'))!.hidden = tab !== selected
    }
    dialog.scrollTop = 0
    if (selected.getAttribute('aria-controls') === 'apModelPage') {
      models.refresh()
      void refreshKokoro()
    } else window.clearTimeout(kokoroTimer)
  }
  for (const tab of tabs) tab.onclick = () => selectPage(tab)
  el('voiceSettings').onclick = () => {
    selectPage(tabs[0]!)
    history.open = false
    quiet()
    discard()
    window.clearTimeout(savedTimer)
    banner.hidden = true
    note.textContent = empty
    try {
      display(core.readSettings())
    } catch (error) {
      display(core.defaults)
      note.textContent = message(error)
    }
    dialog.showModal()
    dialog.scrollTop = 0
  }
  const close = () => {
    window.clearTimeout(kokoroTimer)
    discard()
    stop()
    dialog.close()
  }
  button('Close').onclick = button('Cancel').onclick = close
  dialog.addEventListener(
    'cancel',
    () => {
      window.clearTimeout(kokoroTimer)
      discard()
      stop()
    },
    { signal },
  )
  dialog.addEventListener(
    'close',
    () => {
      if (!dialog.open) {
        window.clearTimeout(kokoroTimer)
        discard()
        stop()
      }
    },
    { signal },
  )
  dialog.addEventListener(
    'input',
    () => {
      if (test) stop('参数已改变，测试已停止。')
      else note.textContent = empty
      refresh()
    },
    { signal },
  )
  button('Restore').onclick = () => {
    stopPreview()
    discard()
    stop('已恢复默认值，点击保存后生效。')
    display(core.defaults)
  }
  button('KokoroDownload').onclick = () => {
    if (test) stop()
    button('KokoroDownload').disabled = true
    el('apKokoroState').textContent = '正在开始下载…'
    void (async () => {
      try {
        const reply = await core.speech({ op: 'kokoro-download' }, signal)
        if (signal.aborted) return
        renderKokoro(reply.ok ? reply.kokoro : undefined)
        if (reply.ok && reply.kokoro?.installing)
          kokoroTimer = window.setTimeout(() => void refreshKokoro(), 700)
      } catch {
        if (!signal.aborted) {
          button('KokoroDownload').disabled = false
          el('apKokoroState').textContent = '无法开始下载，请检查网络后重试。'
        }
      }
    })()
  }
  button('Preview').onclick = () => {
    stopPreview()
    void preview()
  }
  button('Learn').onclick = () => void preview(true)
  button('VoiceEnroll').onclick = () => void recordVoice('enroll')
  button('VoiceTest').onclick = () => void recordVoice('test')
  button('VoiceForget').onclick = () => {
    stop()
    void (async () => {
      try {
        await core.voiceprint.remove()
        voiceNote('声纹已删除。开启“仅发送已录入说话人”时，开麦前需要重新录入。')
      } catch (error) {
        voiceNote(message(error))
      }
      await showVoiceState()
    })()
  }
  button('Forget').onclick = () => {
    stop()
    try {
      core.forgetTemplate()
      discard()
      refresh()
      note.textContent = '本机模板已删除。请选择其他模型或重新录入。'
    } catch (error) {
      note.textContent = message(error)
    }
  }
  button('Save').onclick = () => {
    stop()
    try {
      core.saveSettings(read(), draft)
      desk.dispatchEvent(new Event('voice-settings-saved'))
      close()
      banner.textContent = '语音设置已保存，下次开麦生效。'
      banner.hidden = false
      savedTimer = window.setTimeout(() => {
        banner.hidden = true
      }, 2800)
    } catch (error) {
      note.textContent = message(error)
    }
  }
  signal.addEventListener(
    'abort',
    () => {
      window.clearTimeout(kokoroTimer)
      window.clearTimeout(savedTimer)
      discard()
      stop()
    },
    { once: true },
  )
}
