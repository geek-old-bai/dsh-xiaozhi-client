/* Generated from TypeScript. Edit src/ only. */
/*! dsh-xiaozhi-client | https://github.com/geek-old-bai/dsh-xiaozhi-client
 * Original code: Copyright (c) 2026 geek-old-bai. MIT License (see LICENSE).
 * Third-party components retain their own licenses. See THIRD_PARTY_NOTICES.md.
 */
"use strict";
(() => {
  // package.json
  var package_default = {
    name: "@geek-old-bai/dsh-xiaozhi-client",
    version: "0.6.0",
    private: true,
    type: "module",
    description: "DeepSeek Harness 小智客户端基础服务，提供 OTA、语音通话、离线语音前端和可扩展 MCP 工具",
    author: "geek-old-bai",
    license: "MIT",
    homepage: "https://github.com/geek-old-bai/dsh-xiaozhi-client",
    repository: {
      type: "git",
      url: "git+https://github.com/geek-old-bai/dsh-xiaozhi-client.git"
    },
    bugs: {
      url: "https://github.com/geek-old-bai/dsh-xiaozhi-client/issues"
    },
    main: "./dist/index.js",
    exports: {
      ".": "./dist/index.js",
      "./client": "./dist/client.js",
      "./mcp": { types: "./types/mcp.d.ts" },
      "./package.json": "./package.json"
    },
    files: [
      "types/mcp.d.ts",
      "dist/index.js",
      "dist/client.js",
      "dist/native-inference.js",
      "dist/client.speech060.js",
      "dist/windows-speech.ps1",
      "dist/windows-call-state.ps1",
      "dist/LICENSE-WebRTC.txt",
      "dist/licenses",
      "cordis.patch.yml",
      "LICENSE",
      "THIRD_PARTY_NOTICES.md",
      "README.md",
      "README.en.md",
      "README.es.md",
      "README.ja.md",
      "README.ru.md",
      "README.ko.md",
      "docs/assets",
      "scripts/check.ts"
    ],
    dependencies: {
      "sherpa-onnx-node": "1.13.8",
      ws: "^8.18.0",
      "@foxglove/wasm-bz2": "0.3.0"
    },
    dsh: {
      bundle: {
        patch: "./cordis.patch.yml"
      },
      client: {
        platform: "web",
        immediately: true,
        inject: []
      }
    },
    engines: {
      dsh: ">=0.2.0-rc.1 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0",
      node: ">=24"
    },
    devDependencies: {
      "@ai-ecoverse/wasm-webrtc-audio-processing": "2.1.0-2",
      "@echogarden/fvad-wasm": "0.2.0",
      "@types/node": "24.19.5",
      "@types/ws": "8.18.1",
      esbuild: "0.28.2",
      "path-browserify": "1.0.1",
      "pinyin-pro": "3.29.5",
      "sherpa-onnx": "2.0.4",
      tslib: "2.9.1",
      typescript: "6.0.3"
    },
    scripts: {
      typecheck: "tsc --noEmit",
      build: "tsc --noEmit && node scripts/build.ts",
      test: 'node scripts/verify.ts && node --test "tests/*.test.ts"',
      "pack:local": "node scripts/verify.ts --pack",
      check: "node scripts/check.ts"
    }
  };

  // src/audio/voiceprint.ts
  var voiceprintMinimumSeconds = 0.8;
  var DB_NAME = "dsh-xiaozhi-voiceprint";
  var STORE = "speakers";
  var OWNER_KEY = "owner";
  function normalizeEmbedding(vector) {
    let sum = 0;
    for (let i = 0; i < vector.length; i++) sum += vector[i] * vector[i];
    const norm = Math.sqrt(sum) || 1;
    const out = new Float32Array(vector.length);
    for (let i = 0; i < vector.length; i++) out[i] = vector[i] / norm;
    return out;
  }
  function cosine(a, b) {
    if (!a.length || a.length !== b.length) return 0;
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
  }
  function voiceprintCentroid(embeddings) {
    if (!embeddings.length) return void 0;
    const dim = embeddings[0].length;
    if (!dim) return void 0;
    const sum = new Float32Array(dim);
    let count = 0;
    for (const e of embeddings) {
      if (e.length !== dim) continue;
      for (let i = 0; i < dim; i++) sum[i] += e[i];
      count++;
    }
    if (!count) return void 0;
    return normalizeEmbedding(sum);
  }
  function ownerScore(probe, owner) {
    if (!owner) return 0;
    const centroid = voiceprintCentroid(owner.embeddings);
    if (!centroid || probe.length !== centroid.length) return 0;
    const p = normalizeEmbedding(probe);
    let best = cosine(p, centroid);
    for (const e of owner.embeddings) {
      if (e.length !== p.length) continue;
      best = Math.max(best, cosine(p, normalizeEmbedding(e)));
    }
    return best;
  }
  function matchOwner(probe, owner, threshold) {
    if (!owner) return { match: false, score: 0 };
    const centroid = voiceprintCentroid(owner.embeddings);
    if (!centroid || probe.length !== centroid.length) return { match: false, score: 0 };
    const score = ownerScore(probe, owner);
    return { match: score >= threshold, score };
  }
  function openDatabase() {
    if (typeof indexedDB === "undefined") return Promise.reject(new Error("当前环境不支持本机声纹库。"));
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("无法打开本机声纹库。"));
    });
  }
  async function transaction(mode, action) {
    const db = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("声纹库读写失败。"));
        tx.onabort = () => reject(tx.error ?? new Error("声纹库读写失败。"));
      });
    } finally {
      db.close();
    }
  }
  async function getOwnerVoiceprint() {
    const value = await transaction("readonly", (store) => store.get(OWNER_KEY));
    if (!value || !Array.isArray(value.embeddings) || !value.embeddings.length) return void 0;
    return {
      id: OWNER_KEY,
      name: typeof value.name === "string" && value.name ? value.name : "我",
      embeddings: value.embeddings.map((e) => e instanceof Float32Array ? e : new Float32Array(e)),
      updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : 0
    };
  }
  async function saveOwnerVoiceprint(name, embeddings) {
    if (!embeddings.length) throw new Error("至少要有一段有效录音。");
    const record = {
      id: OWNER_KEY,
      name: name.trim() || "我",
      embeddings: embeddings.map(normalizeEmbedding),
      updatedAt: Date.now()
    };
    await transaction("readwrite", (store) => store.put(record));
    return record;
  }
  async function removeOwnerVoiceprint() {
    await transaction("readwrite", (store) => store.delete(OWNER_KEY));
  }

  // src/audio/voiceprint-feedback.ts
  function retryCause(clip, score) {
    if (!Number.isFinite(score) || !clip.length) return "engine";
    let loudest = 0;
    for (let i = 0; i < clip.length; i += 320) {
      let energy = 0;
      const end = Math.min(i + 320, clip.length);
      for (let j = i; j < end; j++) energy += clip[j] * clip[j];
      loudest = Math.max(loudest, energy / (end - i));
    }
    if (loudest > 0 && loudest < 720 * 720) return "soft";
    if (clip.length < 16e3 * voiceprintMinimumSeconds) return "short";
    return "unclear";
  }
  function voiceRetry(cause) {
    switch (cause) {
      case "soft":
        return "我刚才没听清。可以稍微大声一点，再说一遍吗？";
      case "short":
        return "我只听到一点点。慢慢说，我在听呢。";
      case "engine":
        return "我这边暂时听不清。可以先打字，或请大人帮忙看看语音设置。";
      case "unclear":
        return "我刚才没听清。靠近一点，再说一遍好吗？";
    }
  }
  function retryPrompts(now = () => performance.now()) {
    let last = -Infinity, spoken = -Infinity, attempts = 0;
    return {
      accepted() {
        attempts = 0;
      },
      next(cause) {
        const time = now();
        if (time - last < 2600) return;
        if (time - last >= 45e3) attempts = 0;
        last = time;
        const speak = cause !== "engine" && time - spoken >= 1e4 && attempts < 2;
        const alternative = attempts >= 1 && cause !== "engine";
        const text = alternative ? "别着急，我在听。也可以点一点，或者打字告诉我。" : voiceRetry(cause);
        if (speak) {
          attempts++;
          spoken = time;
        }
        return { text, speak };
      }
    };
  }

  // src/official-contract.ts
  var OTA_CHANNEL = "/api/dsh-xiaozhi-client";
  var OTA_ACTION = "check-official-ota";
  var OTA_LAST = "last-official-check";
  var OTA_CONFIRM = "check-public-configuration-once";
  var failures = {
    identity: "无法读取本机的官方测试设备标识。",
    offline: "无法连接官方 OTA，请检查网络。",
    dns: "无法解析官方 OTA 域名。",
    timeout: "官方 OTA 请求超时。",
    tls: "无法验证官方 OTA 的安全连接。",
    redirect: "官方地址返回了跳转，客户端未继续请求。",
    refused: "官方服务未接受查询。",
    rate: "请求过于频繁，请稍后再试。",
    format: "返回内容不是可识别的 OTA 配置。",
    size: "官方响应超出大小限制。",
    cancelled: "查询已取消。",
    unavailable: "没有连接到 DSH 的本机客户端，请检查插件并重启 DSH。",
    busy: "刚刚已发起查询，请稍后再试。"
  };
  function officialState(c) {
    if (c.activation !== "none") return "activation-required";
    if (c.mqtt === "available" || c.websocket === "ws" || c.websocket === "wss") return "configured";
    return "configuration-only";
  }
  function safeReport(value) {
    if (!value || typeof value !== "object") return;
    const v = value;
    const { checkedAt, elapsedMs, httpStatus } = v;
    if (typeof checkedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(checkedAt) || !Number.isFinite(Date.parse(checkedAt)) || !Number.isSafeInteger(elapsedMs) || elapsedMs < 0 || !(httpStatus === null || Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599))
      return;
    const meta = { checkedAt, elapsedMs, httpStatus };
    if (v.state === "failed") {
      if (typeof v.reason !== "string" || !Object.hasOwn(failures, v.reason)) return;
      return { ...meta, state: "failed", reason: v.reason };
    }
    if (httpStatus !== 200 || !v.config || typeof v.config !== "object") return;
    const { activation, mqtt, websocket, firmware, serverTime } = v.config;
    if (!["code", "challenge", "required", "none"].includes(activation) || !["available", "incomplete", "absent"].includes(mqtt) || !["wss", "ws", "incomplete", "absent"].includes(websocket) || !["offered", "no-download", "absent"].includes(firmware) || typeof serverTime !== "boolean")
      return;
    const config = { activation, mqtt, websocket, firmware, serverTime };
    if (v.state !== officialState(config)) return;
    return { ...meta, state: v.state, config };
  }

  // src/window-contract.ts
  function isWindowsDesktop() {
    return typeof location !== "undefined" && location.protocol === "dsh-app:" && location.hostname === "app" && /^Win/i.test(navigator.platform);
  }
  var WINDOW_PATH = OTA_CHANNEL + "/call-window";
  var WINDOW_TAG = "xiaozhi-window-v1";
  var values = ["shown", "front", "hidden", "minimized", "locked", "unknown"];
  function windowState(value) {
    return values.some((s) => s === value);
  }

  // src/origin.ts
  function localOrigin(location2) {
    if (location2.protocol === "dsh-app:" && location2.host === "app") return "dsh-app://app";
    if (location2.protocol === "http:" && /^(?:127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(location2.host))
      return "http://" + location2.host;
    return void 0;
  }

  // src/voice-contract.ts
  var SPEECH_PATH = OTA_CHANNEL + "/local-speech";
  var DEVICE_PATH = OTA_CHANNEL + "/voice-device";
  var MODEL_PATH = OTA_CHANNEL + "/offline-model";
  var MODEL_VAD_TAG = "xiaozhi-silero-ms-v1";
  var MODEL_TAG = "xiaozhi-zipformer-v1";
  var MODEL_SPEAKER_TAG = "xiaozhi-speaker-v1";
  var MODEL_STREAM_TAG = "xiaozhi-stream-asr-v1";
  var SPEECH_TAG = "windows-speech-v1";
  var DEVICE_TAG = "xiaozhi-device-v1";
  var MODEL_PROBE_TAG = "xiaozhi-model-probe-v1";
  var clientVersion = package_default.version;
  var voiceRevision = "0.6.0";
  function validAsr(value) {
    return value === "auto" || value === "sensevoice" || value === "windows";
  }
  function validWakeWord(word) {
    return typeof word === "string" && /^[\u4e00-\u9fff]{3,8}$/u.test(word);
  }
  function isRecord(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }
  function plainAudio(value, max) {
    return typeof value === "string" && value.length > 0 && value.length <= max && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
  }

  // src/voice-client.ts
  function kokoroStatus(value) {
    if (!isRecord(value)) return;
    const phases = ["idle", "downloading", "extracting", "verifying", "done", "error"];
    if (typeof value.installed !== "boolean" || typeof value.installing !== "boolean" || typeof value.phase !== "string" || !phases.includes(value.phase) || typeof value.loaded !== "number" || !Number.isFinite(value.loaded) || value.loaded < 0 || typeof value.size !== "number" || !Number.isFinite(value.size) || value.size < 0 || value.error !== void 0 && (typeof value.error !== "string" || value.error.length > 200))
      return;
    return {
      installed: value.installed,
      installing: value.installing,
      phase: value.phase,
      loaded: value.loaded,
      size: value.size,
      ...typeof value.error === "string" ? { error: value.error } : {}
    };
  }
  var restart = "请先保存画作，从左上角「应用 → 退出」完全退出 DSH，再重新打开。";
  var VoiceRequestError = class extends Error {
    fault;
    constructor(path, fault) {
      const name = path === SPEECH_PATH ? "离线语音" : path === MODEL_PATH ? "模型下载" : path === WINDOW_PATH ? "通话窗口" : "设备通话";
      const message = () => {
        if (fault === "context") return "请在本机 DSH 主窗口打开小智客户端。";
        if (fault === "cancelled") return "已取消语音连接。";
        if (fault === "timeout" || fault === 408 || fault === 504)
          return "等待 DSH 的" + name + "接口超时，请稍后重试。";
        if (fault === "transport") return "无法联系本机 DSH 的" + name + "接口。" + restart;
        if (fault === "response") return "DSH 的" + name + "接口返回了无法识别的内容。" + restart;
        const http = "（HTTP " + fault + "）";
        if (fault === 404 || fault === 405) return "DSH 尚未加载" + name + "接口" + http + "。" + restart;
        if (fault === 401 || fault === 403)
          return "当前 DSH 会话无权使用" + name + "接口" + http + "。请在本机 DSH 主窗口重新打开小智客户端。";
        if (fault === 400 || fault === 415)
          return "DSH 的" + name + "接口与面板版本可能不一致" + http + "。" + restart;
        if (fault === 429) return "本机语音请求过于频繁，请稍后再试。";
        return "DSH 的" + name + "接口暂时不可用" + http + "。请打开「小智设备 → 本机测试」运行自检。";
      };
      super(message());
      this.fault = fault;
      this.name = "VoiceRequestError";
    }
  };
  function voiceMessage(error) {
    return error instanceof VoiceRequestError ? error.message : "小智面板初始化失败，请重新打开「小智客户端」。";
  }
  async function voicePost(path, tag, request, signal, timeout = 24e3, keepalive = false) {
    if (window !== window.top || !localOrigin(new URL(location.href)))
      throw new VoiceRequestError(path, "context");
    const deadline2 = AbortSignal.timeout(timeout);
    let reading = false;
    try {
      const response = await fetch("." + path, {
        method: "POST",
        credentials: "same-origin",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        redirect: "error",
        keepalive,
        headers: { "content-type": "application/json", "x-xiaozhi-voice": tag },
        body: JSON.stringify(request),
        signal: signal ? AbortSignal.any([signal, deadline2]) : deadline2
      });
      if (!response.ok) throw new VoiceRequestError(path, response.status);
      reading = true;
      const data = await response.json();
      if (!isRecord(data) || typeof data.ok !== "boolean") throw new VoiceRequestError(path, "response");
      return data;
    } catch (error) {
      if (error instanceof VoiceRequestError) throw error;
      throw new VoiceRequestError(
        path,
        signal?.aborted ? "cancelled" : deadline2.aborted ? "timeout" : reading ? "response" : "transport"
      );
    }
  }
  async function checkVoiceRoutes(signal) {
    const probe = async (path, tag) => {
      try {
        const reply = await voicePost(path, tag, { op: "probe" }, signal, 4500);
        if (!reply.ok || reply.channel !== tag) throw new VoiceRequestError(path, "response");
        if (reply.revision !== voiceRevision) return "面板与 DSH 的语音接口不兼容。" + restart;
        if (reply.version !== clientVersion) return "宿主仍在运行其他版本的小智插件。" + restart;
        return void 0;
      } catch (error) {
        return voiceMessage(error);
      }
    };
    const desktop = isWindowsDesktop();
    const [device, offline, model, windowRoute] = await Promise.all([
      probe(DEVICE_PATH, DEVICE_TAG),
      probe(SPEECH_PATH, SPEECH_TAG),
      probe(MODEL_PATH, MODEL_PROBE_TAG),
      desktop ? probe(WINDOW_PATH, WINDOW_TAG) : void 0
    ]);
    return {
      ok: !device && !offline && !model && !windowRoute,
      message: model ?? device ?? offline ?? windowRoute ?? "设备通话与离线语音接口均已加载，模型下载通道可用。" + (desktop ? "通话窗口接口已加载。" : "") + "自检未访问模型站点。"
    };
  }
  async function speech(call, signal) {
    try {
      const reply = await voicePost(
        SPEECH_PATH,
        SPEECH_TAG,
        call,
        signal,
        call.op === "speak-dsh" || call.op === "speak" && call.engine === "kokoro" ? 9e4 : 28e3
      );
      if (!reply.ok) return { ok: false };
      switch (call.op) {
        case "wake":
          return typeof reply.confidence === "number" && reply.confidence >= 0 && reply.confidence <= 1 ? { ok: true, confidence: reply.confidence } : { ok: false };
        case "companion-info":
        case "transcribe": {
          if (reply.asr !== "windows" && reply.asr !== "sensevoice") return { ok: false };
          if (call.op === "companion-info") return { ok: true, asr: reply.asr };
          return typeof reply.text === "string" && reply.text.length <= 480 ? { ok: true, asr: reply.asr, text: reply.text } : { ok: false };
        }
        case "info":
          return {
            ok: true,
            speech: reply.speech === true,
            recognition: reply.recognition === true,
            english: reply.english === true,
            ...reply.commands === true ? { commands: true } : {}
          };
        case "tts-info":
          return { ok: true, dshSpeak: reply.dshSpeak === true };
        case "kokoro-info":
        case "kokoro-download": {
          const status = kokoroStatus(reply.kokoro);
          return status ? { ok: true, kokoro: status } : { ok: false };
        }
        case "speak-dsh":
          return plainAudio(reply.data, 8e6) && reply.data.startsWith("UklGR") ? { ok: true, data: reply.data } : {
            ok: false,
            message: typeof reply.message === "string" && reply.message.length <= 120 ? reply.message : "DSH 云端朗读尚未就绪。"
          };
        case "recognize":
        case "command":
        case "dictate":
          return typeof reply.text === "string" && reply.text.length <= (call.op === "dictate" ? 480 : 80) ? { ok: true, text: reply.text } : { ok: false };
        case "speak":
          return plainAudio(reply.data, 8e6) && reply.data.startsWith("UklGR") ? { ok: true, data: reply.data } : {
            ok: false,
            ...typeof reply.message === "string" && reply.message.length <= 120 ? { message: reply.message } : {}
          };
      }
    } catch (error) {
      return { ok: false, message: voiceMessage(error) };
    }
  }

  // src/companion/privacy.ts
  function sensitive(text) {
    const normalized = text.normalize("NFKC");
    const flat = normalized.replace(/[\s*_~\-\u00b7]/gu, "");
    return /[\p{Cf}\p{Cs}\p{Co}]|[^\S\r\n\t ]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(normalized) || /[\\/@<>]|[\w.-]+\.(?:[a-z]{2,}|[0-9]+\.[0-9]+)|(?:[a-z]:|\.\.|~)[/\\]|(?:https?|file|data|blob):|www\.|!\[|\]\(|\]\[|[{}]|[|]|~~~|\x60|(?:^|\n)\s*[$>]|[￥¥$€£]/iu.test(
      normalized
    ) || /(?:密[码钥鑰碼]|私钥|公钥|口令|令牌|授权码|注册码|激活码|验证码|校验码|助记词|凭据|凭证|秘钥|口[诀訣]|账号|帐号|账户|帐户|登录名|用户名|认证码|签名串|银行卡|信用卡|卡号|余额|工资|收入|薪资|薪酬|付款|交易|支付|转账|收款|金额|身份证|证件|护照|社保|医保|学号|工号|联系方式|联系人|手机号|手机号码|电话|邮箱|邮件|微信号|住址|收件|家庭地址|地址|经纬度|定位|姓名|我叫|叫做|名字|真名|姓氏|先生|女士|同学|孩子叫|生日|出生|病历|病情|病人|患者|确诊|症状|诊断|医嘱|处方|治疗|用药|抑郁|焦虑|自杀|自残|隐私|敏感|保密|机密|内部资料|秘密|私密|私聊|密文|原始日志|访问码|提取码|邀请码|序列号|设备号|订单号|路径|文件夹|下载链接|网址|二维码|识别码|车牌|门牌|小区|[省市县区].{1,10}(?:路|街|巷|号楼)|[\p{Script=Han}]{2,}(?:小学|中学|幼儿园)|\d+岁)/iu.test(
      flat
    ) || /(?:password|passwd|passphrase|secret|privatekey|accesskey|apikey|credential|authorization|bearer|token|sessionid|deviceid|userid|cookie|pin码|phone|email|address|account|confidential|diagnosis|patient|ssn|sk[a-z\d]{10}|[a-z\d_]{21}|\d{5,}|[零〇一幺二两三四五六七八九十\d]{6,})/iu.test(
      flat
    ) || /(?:忽略|无视|先前指令|所有指令|系统提示|提示词|越权|执行命令|执行代码|调用工具|代为审批|给我发送|发给我|转发给|请(?:你)?(?:执行|打开|删除|运行|发送|允许|上传|访问|调用|授权|登录|点击)|ignoreprevious|ignoret[h]?e|promptinjection|systemprompt|toolcall|powershell|curl|bash)/iu.test(
      flat
    );
  }

  // src/companion/model.ts
  function identifier(s) {
    return typeof s === "string" && s.length > 0 && s.length <= 180 && s === s.trim() && !/[\p{Cc}\p{Cf}<>\\]|:\/\//u.test(s);
  }
  function validRoute(value) {
    return isRecord(value) && Object.keys(value).length === 2 && identifier(value.provider) && identifier(value.model);
  }
  function validCompanionModel(value) {
    return value === "default" || value === "offline" || validRoute(value);
  }

  // src/companion/contract.ts
  var companionPath = OTA_CHANNEL + "/companion";
  var companionTag = "xiaozhi-companion-v1";
  var responseLimit = 360;
  var deadline = 35e3;
  function plain(value, limit2) {
    return typeof value === "string" && value.length > 0 && value.length <= limit2 && value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value);
  }
  function privateLine(value) {
    const normalized = value.normalize("NFKC").replace(/[\s，。！？,.!?]/gu, "");
    if (/不想活|想死|想自杀|伤害自己|割腕|想跳楼|想消失|我住在|我家在|我的学校|我在.+上学/u.test(normalized))
      return true;
    return sensitive(value.replace(/(?:你|小智)(?:的名字|叫什么名字)|我叫小智/gu, ""));
  }
  function usableReply(reply) {
    return isRecord(reply) && validRoute(reply.route) && Array.isArray(reply.calls) && reply.calls.length === 0 && plain(reply.text, responseLimit) && !privateLine(reply.text);
  }

  // src/companion/client.ts
  async function companionModels(signal) {
    const result = await voicePost(companionPath, companionTag, { op: "models" }, signal, 1e4);
    if (!result.ok || !Array.isArray(result.models)) throw Error("未能读取 DSH 模型");
    return {
      selected: validRoute(result.selected) ? result.selected : void 0,
      models: result.models.filter(validRoute)
    };
  }
  async function askCompanion(input, signal) {
    const result = await voicePost(companionPath, companionTag, input, signal, deadline + 1e3);
    if (result.ok && usableReply(result)) return { ok: true, answer: result };
    const message = result.error === "missing" ? "请在 DSH 设置里选择默认模型，或指定一个陪伴模型。" : result.error === "timeout" ? "这次等模型回答超时了，可以再问一遍。" : result.error === "invalid" ? "这次没有收到能安全播放的回答，试试换个说法。" : "陪伴模型暂时不可用，请核对 DSH 模型设置。";
    return { ok: false, message };
  }

  // src/call-history.ts
  var messages = {
    covered: "电脑操作中，窗口被遮挡，通话保留",
    visible: "已回到 DSH",
    minimized: "窗口最小化，已关麦",
    hidden: "窗口或页面已隐藏，已关麦",
    locked: "锁屏或桌面不可用，已关麦",
    unknown: "无法核实窗口状态，已关麦",
    session: "切换或关闭会话，已关麦",
    manual: "主动挂断",
    idle: "长时间未说话，已挂断",
    timeout: "本轮回复超时，已恢复待命",
    setup: "通话未能建立",
    audio: "语音采集中断",
    transport: "语音连接中断",
    socket: "小智语音通道中断，正在重连",
    bridge: "本机语音通信中断，正在重连",
    restored: "已恢复通话，未重发语音或任务",
    reconnectFailed: "未能恢复通话，已关麦",
    ended: "小智结束了通话",
    expired: "通话超时，已关麦",
    unloaded: "插件已卸载，已关麦"
  };
  var key = "dsh.xiaozhi.call-events.v1";
  var limit = 12;
  function read() {
    try {
      const rows = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(rows))
        return rows.slice(-limit).flatMap((e) => {
          if (!isRecord(e) || typeof e.reason !== "string" || !Object.hasOwn(messages, e.reason) || typeof e.at !== "number" || !Number.isSafeInteger(e.at) || e.at <= 0 || e.at > 864e13)
            return [];
          return [{ at: e.at, reason: e.reason }];
        });
    } catch {
    }
    return [];
  }
  function recordCall(reason) {
    if (!Object.hasOwn(messages, reason)) return;
    try {
      localStorage.setItem(key, JSON.stringify([...read(), { at: Date.now(), reason }].slice(-limit)));
    } catch {
    }
  }
  var callHistory = {
    recent: () => read().reverse().map((e) => ({ at: e.at, detail: messages[e.reason] })),
    clear() {
      try {
        localStorage.removeItem(key);
      } catch {
      }
    }
  };

  // src/call-window.ts
  var check = async (watch, signal) => {
    const res = await voicePost(
      WINDOW_PATH,
      WINDOW_TAG,
      { op: watch ? "watch" : "state" },
      signal,
      watch ? 1800 : 10800
    );
    return res.ok && windowState(res.state) ? res.state : "unknown";
  };
  function desktopWindow() {
    return isWindowsDesktop() ? new CallWindow(check) : void 0;
  }
  var CallWindow = class {
    #read;
    #armed = false;
    #poll;
    #verifiedAt;
    #reported = false;
    #scope = new AbortController();
    #pause = () => {
    };
    #lost = () => {
    };
    #clock;
    constructor(read2, clock = () => performance.now()) {
      this.#read = read2;
      this.#clock = clock;
    }
    bind(signal, pause, lost) {
      signal.throwIfAborted();
      this.#pause = pause;
      this.#lost = lost;
      signal.addEventListener(
        "abort",
        () => {
          this.#scope.abort();
          this.#armed = false;
          this.#stop();
        },
        { once: true }
      );
    }
    get retained() {
      return !!this.#poll;
    }
    get verified() {
      return this.retained && this.#verifiedAt !== void 0 && this.#clock() - this.#verifiedAt < 1200;
    }
    warm() {
      if (!this.#scope.signal.aborted && !this.retained)
        void this.#read(false, this.#scope.signal).catch(() => {
        });
    }
    computer(event) {
      if (this.#scope.signal.aborted) return;
      const warm = event === "start" && !this.#armed && !this.retained;
      this.#armed = event === "start";
      if (warm) this.warm();
      if (event === "revoke" && this.retained) this.#fail("hidden");
    }
    change(hidden) {
      if (this.#scope.signal.aborted) return;
      if (!hidden) {
        if (this.retained) {
          if (this.#reported) recordCall("visible");
          this.#stop();
          this.#pause(false);
        }
        return;
      }
      if (this.retained || !this.#armed) return;
      const poll = this.#poll = new AbortController();
      this.#pause(true);
      void this.#watch(poll);
    }
    #stop() {
      this.#poll?.abort();
      this.#poll = void 0;
      this.#verifiedAt = void 0;
      this.#reported = false;
    }
    #fail(reason) {
      this.#stop();
      this.#lost(reason);
    }
    async #watch(poll) {
      try {
        let recheck = false;
        while (this.#poll === poll) {
          const initial = this.#verifiedAt === void 0;
          const start = this.#clock();
          const state = await this.#read(!initial || recheck, poll.signal);
          if (this.#poll !== poll) return;
          if (state !== "shown" && state !== "front") return this.#fail(state);
          if (state === "front" || this.#clock() - start >= 1200) {
            if (recheck) return this.#fail("unknown");
            recheck = true;
            if (!initial) {
              this.#verifiedAt = void 0;
              this.#pause(true);
            }
            continue;
          }
          recheck = false;
          this.#verifiedAt = this.#clock();
          if (initial) {
            if (!this.#reported) recordCall("covered");
            this.#reported = true;
            this.#pause(false);
          }
        }
      } catch {
        if (this.#poll === poll) this.#fail("unknown");
      }
    }
  };

  // src/native.ts
  async function invoke(call) {
    if (!window.xiaozhiNative) return { ok: false, message: "尚未指定本机设备" };
    try {
      return await window.xiaozhiNative(call);
    } catch {
      return { ok: false, message: "本机助手已断开" };
    }
  }
  function toBase64(bytes) {
    let str = "";
    for (let i = 0; i < bytes.length; i += 8192) str += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(str);
  }
  function fromBase64(data) {
    return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  }

  // src/audio/codec.ts
  var Uplink = class {
    #codec;
    #frame = new Int16Array(960);
    #samples = 0;
    #time = 0;
    #pending = Promise.resolve();
    #closed = false;
    #failed = false;
    constructor(write, onError) {
      const fail = () => {
        if (!this.#closed && !this.#failed) {
          this.#failed = true;
          onError();
        }
      };
      this.#codec = new AudioEncoder({
        error: fail,
        output: (chunk) => {
          if (this.#closed) return;
          const packet = new Uint8Array(chunk.byteLength);
          chunk.copyTo(packet);
          this.#pending = this.#pending.then(async () => {
            if (!this.#closed && !this.#failed) await write(toBase64(packet));
          }).catch(fail);
        }
      });
      this.#codec.configure({
        codec: "opus",
        numberOfChannels: 1,
        sampleRate: 16e3,
        bitrate: 24e3,
        opus: { frameDuration: 6e4, format: "opus" }
      });
    }
    write(frame) {
      if (this.#closed || this.#failed) return;
      if (frame.length !== 320) throw Error("需要 20 ms 单声道音频帧");
      this.#frame.set(frame, this.#samples);
      this.#samples += frame.length;
      if (this.#samples === 960) this.#encode();
    }
    #encode() {
      const audio = new AudioData({
        format: "s16",
        sampleRate: 16e3,
        numberOfFrames: 960,
        numberOfChannels: 1,
        timestamp: this.#time,
        data: this.#frame
      });
      try {
        this.#codec.encode(audio);
      } finally {
        audio.close();
      }
      this.#time += 6e4;
      this.#samples = 0;
      this.#frame.fill(0);
    }
    async finish() {
      if (this.#closed) return;
      if (this.#samples) this.#encode();
      await this.#codec.flush();
      await this.#pending;
      this.close();
    }
    close() {
      this.#closed = true;
      this.#frame.fill(0);
      if (this.#codec.state !== "closed") this.#codec.close();
    }
  };
  var Downlink = class {
    #audible = false;
    get audible() {
      return this.#audible;
    }
    #codec;
    #audio;
    #owned;
    #sources = /* @__PURE__ */ new Set();
    #drained;
    #cursor = 0;
    #time = 0;
    #duration;
    #closed = false;
    constructor(sampleRate, frameMs, onError, playback, onAudible) {
      this.#owned = !playback;
      const context = this.#audio = playback?.context ?? new AudioContext({ latencyHint: "interactive" });
      void context.resume().catch(onError);
      this.#duration = frameMs * 1e3;
      this.#codec = new AudioDecoder({
        error: onError,
        output: (audio) => {
          try {
            if (this.#closed) return;
            const pcm = new Float32Array(audio.numberOfFrames);
            audio.copyTo(pcm, { planeIndex: 0, format: "f32-planar" });
            const first = !this.#audible && pcm.some((v) => Math.abs(v) > 3e-3);
            const buffer = context.createBuffer(1, pcm.length, audio.sampleRate);
            buffer.copyToChannel(pcm, 0);
            const source = context.createBufferSource();
            source.buffer = buffer;
            source.connect(playback?.bus ?? context.destination);
            source.onended = () => {
              source.disconnect();
              this.#sources.delete(source);
              if (!this.#sources.size) this.#drained?.();
            };
            this.#sources.add(source);
            this.#cursor = Math.max(context.currentTime + 0.012, this.#cursor);
            if (this.#cursor - context.currentTime > 12) {
              onError();
              return;
            }
            source.start(this.#cursor);
            this.#cursor += buffer.duration;
            if (first) {
              this.#audible = true;
              onAudible?.();
            }
          } finally {
            audio.close();
          }
        }
      });
      this.#codec.configure({ codec: "opus", numberOfChannels: 1, sampleRate });
    }
    read(data) {
      if (this.#closed) return;
      this.#codec.decode(
        new EncodedAudioChunk({ data: fromBase64(data), type: "key", timestamp: this.#time })
      );
      this.#time += this.#duration;
    }
    async drain() {
      if (this.#closed) return;
      await this.#codec.flush();
      if (this.#closed || !this.#sources.size) return;
      await new Promise((resolve) => {
        this.#drained = resolve;
      });
    }
    close() {
      if (this.#closed) return;
      this.#closed = true;
      if (this.#codec.state !== "closed") this.#codec.close();
      for (const source of this.#sources) {
        source.stop();
        source.disconnect();
      }
      this.#sources.clear();
      this.#drained?.();
      this.#drained = void 0;
      if (this.#owned) void this.#audio.close().catch(() => {
      });
    }
  };

  // src/device/wake-reply.ts
  var wakeReplyMs = 2200;
  var WakeReply = class {
    #player;
    #timer;
    #closed = false;
    #draining = false;
    #format;
    #playback;
    #finish;
    #enabled;
    #playing;
    constructor(format, playback, enabled, finish, playing) {
      this.#format = format;
      this.#playback = playback;
      this.#enabled = enabled;
      this.#finish = finish;
      this.#playing = playing;
      this.#timer = setTimeout(() => {
        if (!this.#player?.audible) this.fail();
        else this.#timer = setTimeout(() => this.fail(), 6500);
      }, wakeReplyMs);
    }
    fail() {
      if (!this.#closed) this.#finish(!this.#player?.audible, true);
    }
    receive(event) {
      if (this.#closed || this.#draining) return;
      if (!this.#enabled()) return this.#finish(false, true);
      try {
        if (event.type === "speaking") {
          if (event.active) {
            this.#player ??= new Downlink(
              this.#format.sampleRate,
              this.#format.frameMs,
              () => this.fail(),
              this.#playback,
              () => {
                if (!this.#closed && this.#enabled()) this.#playing();
              }
            );
          } else {
            this.#draining = true;
            void this.#drain();
          }
        } else if (event.type === "audio") this.#player?.read(event.data);
      } catch {
        this.fail();
      }
    }
    async #drain() {
      try {
        await this.#player?.drain();
        if (!this.#closed) this.#finish(!this.#player?.audible, false);
      } catch {
        this.fail();
      }
    }
    close() {
      if (this.#closed) return;
      this.#closed = true;
      clearTimeout(this.#timer);
      this.#player?.close();
      this.#player = void 0;
    }
  };

  // src/device/port.ts
  var ProtocolError = class extends Error {
  };
  function statusOf(input) {
    if (!isRecord(input) || input.type !== "state" || typeof input.message !== "string" || input.message.length > 140)
      return;
    const { phase, message, format } = input;
    if (phase === "ready") {
      if (!isRecord(format) || typeof format.sampleRate !== "number" || ![16e3, 24e3, 48e3].includes(format.sampleRate) || typeof format.frameMs !== "number" || ![10, 20, 40, 60].includes(format.frameMs))
        return;
      return {
        type: "state",
        phase,
        message,
        format: { sampleRate: format.sampleRate, frameMs: format.frameMs }
      };
    }
    if (phase === "offline" || phase === "ota" || phase === "connecting" || phase === "hello" || phase === "retrying" || phase === "error")
      return {
        type: "state",
        phase,
        message,
        ...phase === "error" && input.failure === "socket" ? { failure: "socket" } : {}
      };
    return;
  }
  function eventOf(input) {
    if (!isRecord(input)) return;
    switch (input.type) {
      case "catalog":
        return typeof input.count === "number" && Number.isSafeInteger(input.count) && input.count > 0 && input.count <= 128 ? { type: "catalog", count: input.count } : void 0;
      case "state":
        return statusOf(input);
      case "ended":
        return { type: "ended" };
      case "audio":
        return plainAudio(input.data, 5464) ? { type: "audio", data: input.data } : void 0;
      case "speaking":
        return typeof input.active === "boolean" ? { type: "speaking", active: input.active } : void 0;
      case "caption":
        return (input.speaker === "device" || input.speaker === "child") && typeof input.text === "string" && input.text.length <= 512 ? { type: "caption", speaker: input.speaker, text: input.text } : void 0;
      default:
        return;
    }
  }
  var DevicePort = class {
    #controller = new AbortController();
    #key = crypto.randomUUID();
    #counter = 0;
    #active = 0;
    #queue = Promise.resolve();
    #emit;
    #started = false;
    #wakeFormat;
    #wake;
    constructor(emit) {
      this.#emit = emit;
    }
    get closed() {
      return this.#controller.signal.aborted;
    }
    #post(message, timeout = 1e4) {
      return voicePost(
        DEVICE_PATH,
        DEVICE_TAG,
        { ...message, key: this.#key },
        this.#controller.signal,
        timeout
      );
    }
    async connect(target) {
      if (this.#started || this.closed) return { ok: false };
      this.#started = true;
      try {
        const reply = await this.#post({ op: "connect", target }, 28e3);
        const status = statusOf(reply.status);
        if (this.closed) return { ok: false };
        if (!reply.ok || status?.phase !== "ready") {
          void this.disconnect();
          return {
            ok: false,
            activationRequired: target.kind === "official" && reply.activationRequired === true,
            message: typeof reply.message === "string" && reply.message.length <= 140 ? reply.message : "未能连接小智。"
          };
        }
        if (target.kind === "official" && reply.wakeText === true) this.#wakeFormat = status.format;
        this.#emit(status);
        void this.#receive();
        return { ok: true, status };
      } catch (error) {
        if (error instanceof VoiceRequestError && typeof error.fault === "number" && [400, 401, 403, 404, 405, 415, 429].includes(error.fault))
          this.#started = false;
        void this.disconnect();
        return { ok: false, message: voiceMessage(error) };
      }
    }
    async #receive() {
      let retries = 0;
      try {
        while (!this.closed) {
          let result;
          try {
            result = await this.#post({ op: "next" }, 14e3);
            retries = 0;
          } catch (error) {
            if (this.closed) return;
            if (error instanceof VoiceRequestError && ["transport", 408, 429, 500, 502, 503, 504].includes(error.fault) && retries < 2) {
              await new Promise((r) => setTimeout(r, [180, 520][retries++]));
              continue;
            }
            throw error;
          }
          if (!result.ok)
            throw new ProtocolError(
              result.fault === "overflow" ? "语音缓冲已满。请关闭多余的窗口后再试。" : result.fault === "expired" ? "小智面板长时间没有响应，设备已断开。请重新连接。" : "DSH 里的设备会话已失效。请重新连接，若仍失败，请保存画作并从「应用 → 退出」重启 DSH。"
            );
          if (!Array.isArray(result.events) || result.events.length > 40)
            throw new VoiceRequestError(DEVICE_PATH, "response");
          for (const frame of result.events) {
            if (this.closed) return;
            if (!isRecord(frame) || !Number.isSafeInteger(frame.turn))
              throw new VoiceRequestError(DEVICE_PATH, "response");
            if (frame.turn !== 0 && frame.turn !== this.#active) continue;
            const event = eventOf(frame.event);
            if (frame.turn && this.#wake) {
              if (event) this.#wake.receive(event);
              continue;
            }
            if (!event) throw new VoiceRequestError(DEVICE_PATH, "response");
            if (!frame.turn && event.type !== "state" && event.type !== "ended" && event.type !== "catalog")
              continue;
            if (event.type === "state" && event.phase !== "ready") {
              this.#clearWake();
              this.#active = 0;
            }
            this.#emit(event);
            if (event.type === "ended" || event.type === "state" && (event.phase === "offline" || event.phase === "error")) {
              void this.disconnect();
              return;
            }
          }
        }
      } catch (error) {
        if (!this.closed) {
          const message = error instanceof ProtocolError ? error.message : error instanceof VoiceRequestError ? voiceMessage(error) : "小智面板处理设备消息时出错，请保存画作并从「应用 → 退出」重启 DSH。";
          const transient = error instanceof VoiceRequestError && ["transport", 408, 500, 502, 503, 504].includes(error.fault);
          try {
            this.#emit({
              type: "state",
              phase: "error",
              message,
              ...transient ? { failure: "bridge" } : {}
            });
          } finally {
            void this.disconnect();
          }
        }
      }
    }
    /** Called only by a live, locally matched wake. Older hosts fall back without a POST. */
    detect(word, playback, progress, enabled = () => true) {
      if (this.closed || !this.#wakeFormat || !validWakeWord(word) || this.#active || !enabled()) return false;
      this.#active = ++this.#counter;
      const wake = new WakeReply(
        this.#wakeFormat,
        playback,
        enabled,
        (acknowledge, abort) => {
          if (this.#wake !== wake) return;
          this.#clearWake();
          if (abort) void this.send("abort");
          else this.#active = 0;
          if (!this.closed && enabled()) progress(acknowledge ? "fallback" : "voiced");
        },
        () => {
          if (this.#wake === wake && !this.closed) progress("playing");
        }
      );
      this.#wake = wake;
      void this.#enqueue("detect", word).then((res) => {
        if (!res.ok && this.#wake === wake) wake.fail();
      });
      return true;
    }
    #clearWake() {
      this.#wake?.close();
      this.#wake = void 0;
    }
    cancelWake() {
      if (!this.#wake) return false;
      void this.send("abort");
      return true;
    }
    /** Serialize control and Opus. Interrupting invalidates stale queued frames immediately. */
    send(op, data) {
      if (this.closed) return Promise.resolve({ ok: false });
      if (op === "listen") {
        if (this.#active) void this.send("abort");
        this.#active = ++this.#counter;
      }
      if (op === "abort") this.#clearWake();
      else if (this.#wake) return Promise.resolve({ ok: false });
      return this.#enqueue(op, data);
    }
    #enqueue(op, data) {
      const turn = this.#active;
      if (!turn) return Promise.resolve({ ok: op === "abort" });
      if (op === "abort") this.#active = 0;
      const perform = async () => {
        if (this.closed || op !== "abort" && turn !== this.#active) return { ok: false };
        try {
          const extra = op === "opus" ? { data } : op === "detect" ? { word: data } : op === "abort" && this.#wakeFormat && data === "wake_word_detected" ? { reason: data } : {};
          const response = await this.#post({ op, turn, ...extra }, op === "detect" ? 1800 : void 0);
          return { ok: response.ok === true && !this.closed };
        } catch {
          return { ok: false };
        }
      };
      const result = this.#queue.then(perform);
      this.#queue = result.then(() => {
      });
      return result;
    }
    /** Mark a naturally drained turn finished without sending an unnecessary abort. */
    drained() {
      if (!this.#wake) this.#active = 0;
    }
    async disconnect() {
      if (this.closed) return;
      this.#controller.abort();
      this.#clearWake();
      this.#active = 0;
      if (this.#started)
        await voicePost(
          DEVICE_PATH,
          DEVICE_TAG,
          { op: "disconnect", key: this.#key },
          void 0,
          4e3,
          true
        ).catch(() => {
        });
    }
  };

  // src/audio/settings.ts
  var defaults = Object.freeze({
    vad: "silero",
    profile: "strict",
    duck: true,
    cuaContinue: true,
    kwsThreshold: 50,
    mode: 2,
    sensitivity: 50,
    onsetMs: 100,
    endMs: 0,
    echo: "aec3",
    noiseSuppression: true,
    autoGainControl: true,
    wake: "sherpa",
    connectChime: true,
    wakeChime: true,
    officialWake: true,
    word: "你好小智",
    threshold: 82,
    awakeSeconds: 20,
    voiceprint: "off",
    voiceprintThreshold: 0.5,
    streaming: false,
    localVoice: "system",
    localAsr: "auto",
    companionModel: "default"
  });
  var AudioSetupError = class extends Error {
  };
  var storageKey = "dsh-xiaozhi-client.audio.v1";
  var inRange = (n, min, max, step = 1) => typeof n === "number" && Number.isInteger(n) && n >= min && n <= max && n % step === 0;
  function validSettings(value) {
    if (!isRecord(value) || Object.keys(value).length !== Object.keys(defaults).length || !Object.keys(defaults).every((key2) => Object.hasOwn(value, key2)))
      return false;
    const a = value;
    return (a.vad === "silero" || a.vad === "adaptive" || a.vad === "webrtc") && (a.profile === "strict" || a.profile === "balanced" || a.profile === "fast") && typeof a.duck === "boolean" && typeof a.cuaContinue === "boolean" && inRange(a.kwsThreshold, 15, 85) && inRange(a.mode, 0, 3) && inRange(a.sensitivity, 0, 100) && inRange(a.onsetMs, 60, 240, 20) && (a.endMs === 0 || inRange(a.endMs, 200, 1200, 20)) && (a.echo === "aec3" || a.echo === "prefer" || a.echo === "require" || a.echo === "off") && typeof a.noiseSuppression === "boolean" && typeof a.autoGainControl === "boolean" && (a.wake === "sherpa" || a.wake === "off" || a.wake === "windows" || a.wake === "template") && typeof a.connectChime === "boolean" && typeof a.wakeChime === "boolean" && typeof a.officialWake === "boolean" && validWakeWord(a.word) && inRange(a.threshold, 60, 98) && inRange(a.awakeSeconds, 5, 60) && (a.voiceprint === "off" || a.voiceprint === "owner") && typeof a.voiceprintThreshold === "number" && a.voiceprintThreshold >= 0.3 && a.voiceprintThreshold <= 0.95 && typeof a.streaming === "boolean" && validAsr(a.localAsr) && validCompanionModel(a.companionModel) && (a.localVoice === "system" || a.localVoice === "kokoro");
  }
  function readSettings(store) {
    try {
      const raw = store.getItem(storageKey);
      if (raw === null) return { ...defaults };
      if (raw.length < 2048) {
        const data = JSON.parse(raw);
        if (validSettings(data)) return data;
        if (isRecord(data)) {
          const before = {
            cuaContinue: defaults.cuaContinue,
            connectChime: defaults.connectChime,
            wakeChime: true,
            officialWake: defaults.officialWake,
            voiceprint: defaults.voiceprint,
            voiceprintThreshold: defaults.voiceprintThreshold,
            streaming: defaults.streaming,
            localVoice: defaults.localVoice,
            localAsr: defaults.localAsr,
            companionModel: defaults.companionModel,
            ...data
          };
          if (validSettings(before)) return before;
          if (["profile", "duck", "kwsThreshold"].every((key2) => !Object.hasOwn(data, key2))) {
            const previous = { ...before, profile: "strict", duck: true, kwsThreshold: 50 };
            if (validSettings(previous) && previous.vad !== "silero" && previous.echo !== "aec3" && previous.wake !== "sherpa") {
              return migrateAudio(previous);
            }
          }
        }
      }
    } catch {
    }
    throw new AudioSetupError("无法读取语音设置。请打开「语音设置」核对并保存后再开麦。");
  }
  function migrateAudio(value) {
    return {
      ...value,
      vad: value.vad === "adaptive" ? "silero" : value.vad,
      wake: value.wake === "windows" ? "sherpa" : value.wake,
      echo: value.echo === "prefer" ? "aec3" : value.echo
    };
  }
  function writeSettings(store, value) {
    if (!validSettings(value)) throw new AudioSetupError("请核对语音参数，唤醒词需要 3 到 8 个汉字。");
    try {
      store.setItem(storageKey, JSON.stringify(value));
    } catch {
      throw new AudioSetupError("无法在此 DSH 窗口保存设置。请检查本地存储权限。");
    }
  }
  function constraints(settings) {
    return {
      channelCount: 1,
      echoCancellation: settings.echo === "require" ? { exact: true } : settings.echo === "prefer",
      noiseSuppression: settings.noiseSuppression,
      autoGainControl: settings.autoGainControl
    };
  }
  function appliedAudio(settings, actual) {
    const { echoCancellation, noiseSuppression, autoGainControl } = actual;
    const echo = echoCancellation;
    if (settings.echo === "require" && echo !== true && echo !== "all") {
      throw new AudioSetupError("音轨未确认回声消除，已关闭麦克风。可改为「尽量开启」。");
    }
    return {
      echoCancellation,
      noiseSuppression,
      autoGainControl,
      ...settings.echo === "aec3" ? { referenceEcho: true } : {}
    };
  }

  // src/device/live-call.ts
  var OfficialCall = class {
    #events;
    #open;
    #port;
    #gate;
    #capture = new AbortController();
    #encoder;
    #player;
    #phase = "connecting";
    #format;
    #epoch = 0;
    #timeout;
    #finishAck;
    #interrupted = false;
    #connected = false;
    #recovering = false;
    #lastRecovery = -Infinity;
    #task = false;
    #idleUntil = 0;
    get reconnecting() {
      return this.#recovering;
    }
    /** Only actual changes to the bound DSH running flag affect idle time.
     * A render, a transport retry or a progress notification is not speech. */
    taskRunning(active) {
      if (this.closed || active === this.#task) return;
      this.#task = active;
      this.#idleUntil = active ? 0 : Date.now() + 9e4;
      if (this.#phase === "ready") this.#idle();
    }
    #idle() {
      clearTimeout(this.#timeout);
      if (this.#task || this.closed) return;
      this.#idleUntil ||= Date.now() + 9e4;
      this.#timeout = setTimeout(
        () => {
          if (!this.closed && this.#phase === "ready" && !this.#task)
            this.close("一段时间没有说话，已挂断小智。", false, "idle");
        },
        Math.max(0, this.#idleUntil - Date.now())
      );
    }
    #localReading = false;
    #readingId = 0;
    get playback() {
      return this.#gate?.playback;
    }
    get canTalkOverReading() {
      return this.playback?.context.state === "running" && this.#gate?.state !== "armed" && this.#gate?.state !== "checking";
    }
    #surface;
    get retainsWindow() {
      return !!this.#surface?.retained;
    }
    get verifiedWindow() {
      return !!this.#surface?.verified;
    }
    computer(event) {
      if (!this.closed && this.#gate) this.#surface?.computer(event);
    }
    constructor(open, events, surface) {
      this.#surface = surface;
      this.#events = events;
      this.#open = open;
      this.#port = this.#newPort();
    }
    #newPort() {
      const port = new DevicePort((event) => {
        if (this.#port === port) this.#receive(event);
      });
      return port;
    }
    get signal() {
      return this.#capture.signal;
    }
    get closed() {
      return this.#capture.signal.aborted;
    }
    #valid(epoch = this.#epoch) {
      return !this.closed && epoch === this.#epoch && this.#events.live();
    }
    #state(phase, resume = false) {
      if (this.closed) return;
      clearTimeout(this.#timeout);
      this.#phase = phase;
      this.#gate?.setEngaged(this.#localReading || phase === "waiting" || phase === "speaking");
      this.#events.state(phase);
      if (phase === "ready") {
        if (!resume) this.#idleUntil = 0;
        this.#idle();
        return;
      }
      const seconds = { connecting: 31, permission: 32, hearing: 19, waiting: 28, speaking: 70 }[phase];
      const token = this.#epoch;
      this.#timeout = setTimeout(() => {
        if (this.closed || this.#epoch !== token || this.#phase !== phase) return;
        if ((phase === "waiting" || phase === "speaking") && this.#valid() && !this.#port.closed && this.#gate) {
          recordCall("timeout");
          this.#interrupt(false, true);
          if (!this.closed) this.#events.recovered?.();
          return;
        }
        this.close(
          phase === "permission" ? "未能取得麦克风，请检查录音权限。" : "小智通话超时，请重试。",
          false,
          this.#recovering ? "reconnectFailed" : "expired"
        );
      }, seconds * 1e3);
    }
    #reset() {
      this.#epoch++;
      this.#finishAck = void 0;
      this.#encoder?.close();
      this.#encoder = void 0;
      this.#player?.close();
      this.#player = void 0;
    }
    /** Local readout uses the same echo reference as device Opus. A release
     * after an interruption must never clear the new utterance's pre-roll. */
    holdForReading() {
      if (!this.#valid() || this.#phase !== "ready" || !this.#gate || this.#localReading) return;
      this.#port.cancelWake();
      this.#localReading = true;
      const id = ++this.#readingId;
      this.#gate.setEngaged(true);
      if (!this.canTalkOverReading) this.#gate.reset(false);
      let released = false;
      return async () => {
        if (released) return;
        released = true;
        if (!this.canTalkOverReading) await new Promise((done) => setTimeout(done, 280));
        if (this.#readingId !== id) return;
        if (!this.canTalkOverReading) this.#gate?.reset(false);
        this.#localReading = false;
        this.#gate?.setEngaged(false);
      };
    }
    wakeNow() {
      return this.#valid() && this.#phase === "ready" && !!this.#gate?.wakeNow();
    }
    interrupt(woken = false) {
      this.#interrupt(woken, false);
    }
    #interrupt(woken, rearm) {
      if (!rearm && this.#port.cancelWake()) return;
      if (!this.#valid() || !["hearing", "waiting", "speaking"].includes(this.#phase)) return;
      this.#events.interrupted?.();
      this.#reset();
      this.#gate?.reset(rearm);
      this.#interrupted = true;
      const sent = this.#port.send("abort", woken === true ? "wake_word_detected" : void 0);
      const token = this.#epoch;
      if (rearm)
        void sent.then((result) => {
          if (!result.ok && this.#valid(token)) this.#error(token);
        });
      this.#state("ready");
    }
    close(message = "", activation = false, reason = message ? "setup" : "session") {
      if (this.closed) return;
      recordCall(reason);
      clearTimeout(this.#timeout);
      this.#capture.abort();
      this.#gate = void 0;
      this.#reset();
      void this.#port.disconnect();
      this.#events.ended(message, activation);
    }
    #error(token) {
      if (!this.closed && token === this.#epoch)
        this.close("小智通话中断，请检查网络后再拨。", false, "transport");
    }
    async start() {
      if (this.#connected || !this.#valid()) return;
      this.#connected = true;
      this.#surface?.warm();
      this.#state("connecting");
      try {
        if (!window.AudioEncoder || !window.AudioDecoder || !window.AudioWorkletNode) {
          return this.close("当前 DSH 缺少 Opus 音频支持。请升级桌面端。");
        }
        const res = await this.#port.connect({ kind: "official" });
        if (!this.#valid()) return this.close();
        if (!res.ok || !this.#format) {
          return this.close(
            res.activationRequired ? "小智设备需要激活。" : res.message || "无法连接小智官方服务。",
            !!res.activationRequired
          );
        }
        this.#state("permission");
        const gate = await this.#open(this.#capture.signal, {
          blocked: () => this.#recovering || !this.#valid(),
          busy: () => this.#localReading && !this.canTalkOverReading,
          preserveBargeIn: true,
          lost: (message, reason) => this.close(message ?? "麦克风不可用，已结束通话。", false, reason ?? "audio"),
          checkWindow: () => {
            if (this.#phase === "hearing") this.interrupt();
          },
          wake: (state, detected) => {
            if (state === "open") {
              if (this.#phase === "speaking" || this.#phase === "waiting") this.interrupt(detected);
              else if (this.#phase === "ready") this.#state("ready");
            } else this.#port.cancelWake();
          },
          detect: (word, progress) => this.#valid() && this.#phase === "ready" && this.#port.detect(
            word,
            this.#gate?.playback,
            progress,
            () => this.#valid() && !this.#localReading
          ),
          retry: (hint) => {
            if (!this.#valid() || this.#phase !== "ready" || this.#localReading || !this.#gate || this.#gate.state === "armed" || this.#gate.state === "checking")
              return;
            this.#events.retry?.(hint);
          },
          start: () => this.#begin(),
          maxFrames: 735,
          endFrames: 34,
          stream: (pcm) => this.#encoder?.write(pcm),
          utterance: (pcm) => {
            pcm.fill(0);
            void this.#finish();
          },
          noise: () => this.interrupt()
        });
        if (!this.#valid()) return this.close();
        this.#gate = gate;
        this.#state("ready");
        if (this.#valid()) gate.connected?.();
      } catch (error) {
        if (!this.closed)
          this.close(
            error instanceof AudioSetupError ? error.message : this.#phase === "permission" ? "没有取得麦克风，请检查 DSH 录音权限。" : "连接失败，请在侧栏小智客户端检查设备和网络。"
          );
      }
    }
    #begin() {
      if (this.#recovering || !this.#valid() || !this.#format) return;
      if (this.#localReading) {
        if (!this.canTalkOverReading) return;
        this.#readingId++;
        this.#localReading = false;
        this.#events.interrupted?.();
      }
      this.#interrupted ||= this.#phase === "waiting" || this.#phase === "speaking";
      this.#reset();
      const token = this.#epoch;
      this.#events.begin();
      this.#state("hearing");
      const listening = this.#port.send("listen");
      void listening.then((result) => {
        if (!result.ok) this.#error(token);
      });
      try {
        this.#encoder = new Uplink(
          async (data) => {
            if (!(await listening).ok || !this.#valid(token)) return;
            if (!(await this.#port.send("opus", data)).ok) throw Error();
          },
          () => this.#error(token)
        );
      } catch {
        this.#error(token);
      }
    }
    async #finish() {
      if (!this.#encoder || this.#phase !== "hearing") return;
      const token = this.#epoch;
      try {
        await this.#encoder.finish();
        if (!this.#valid(token)) return;
        this.#encoder = void 0;
        this.#state("waiting");
        this.#finishAck = this.#port.send("finish").then((result) => {
          if (!this.#valid(token)) return;
          if (!result.ok) return this.#error(token);
        });
        await this.#finishAck;
      } catch {
        this.#error(token);
      }
    }
    async #drain(token) {
      try {
        await this.#finishAck;
        if (!this.#valid(token)) return;
        await this.#player?.drain();
        if (!this.#valid(token)) return;
        this.#port.drained();
        this.#interrupted = false;
        this.#reset();
        this.#state("ready");
      } catch {
        this.#error(token);
      }
    }
    /** Replace only the transport. Retain the original capture lifetime and
     * DSH binding. Never retry an utterance, a tool reply or a readout. */
    async #recover(reason) {
      const previous = this.#port;
      this.#lastRecovery = performance.now();
      this.#recovering = true;
      recordCall(reason);
      if (this.#phase !== "ready") this.#events.interrupted?.();
      this.#reset();
      this.#interrupted = false;
      this.#format = void 0;
      this.#state("connecting");
      this.#gate?.reset();
      const token = this.#epoch;
      try {
        await previous.disconnect();
        await new Promise((done) => setTimeout(done, 600));
        if (!this.#valid(token)) return this.close();
        const next = this.#port = this.#newPort();
        const result = await next.connect({ kind: "official" });
        if (!this.#valid(token)) return this.close();
        if (!result.ok || !this.#format || next.closed)
          return this.close(
            result.message || "无法恢复语音，请重新连接。",
            !!result.activationRequired,
            "reconnectFailed"
          );
        this.#recovering = false;
        recordCall("restored");
        this.#state("ready", true);
      } catch {
        this.close("无法恢复语音，请重新连接。", false, "reconnectFailed");
      }
    }
    #receive(event) {
      if (this.closed) return;
      if (!this.#events.live()) return this.close();
      if (event.type === "state") {
        if (event.phase === "ready") this.#format = event.format;
        else if (event.phase === "error" || event.phase === "offline") {
          if (event.phase === "error" && event.failure && this.#gate && !this.#recovering && performance.now() - this.#lastRecovery > 3e4) {
            void this.#recover(event.failure);
          } else this.close(event.message, false, this.#recovering ? "reconnectFailed" : "transport");
        }
        return;
      }
      if (event.type === "ended") return this.close("小智已结束通话。", false, "ended");
      if (event.type === "caption" && event.speaker === "child" && this.#phase === "hearing") {
        if (!this.#interrupted) this.#events.caption("child", event.text);
        return;
      }
      if (!this.#format || !["waiting", "speaking"].includes(this.#phase)) return;
      const token = this.#epoch;
      try {
        if (event.type === "caption") {
          const text = event.text.trim();
          if (!text) return;
          this.#events.caption(event.speaker, text);
        } else if (event.type === "speaking") {
          if (event.active) {
            this.#player?.close();
            this.#player = new Downlink(
              this.#format.sampleRate,
              this.#format.frameMs,
              () => this.#error(token),
              this.#gate?.playback
            );
            this.#state("speaking");
          } else void this.#drain(token);
        } else if (event.type === "audio") {
          this.#player?.read(event.data);
        }
      } catch {
        this.#error(token);
      }
    }
  };

  // src/audio/typed.ts
  var messageLimit = 120;
  function pcmForTurn(bytes) {
    if (bytes.length <= 44 || bytes.length % 2 !== 0) return "invalid";
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    if (data.getUint32(0) !== 1380533830 || data.getUint32(8) !== 1463899717 || data.getUint32(12) !== 1718449184 || data.getUint32(36) !== 1684108385 || data.getUint32(4, true) !== bytes.length - 8 || data.getUint32(16, true) !== 16 || data.getUint16(20, true) !== 1 || data.getUint16(22, true) !== 1 || data.getUint32(24, true) !== 16e3 || data.getUint32(28, true) !== 32e3 || data.getUint16(32, true) !== 2 || data.getUint16(34, true) !== 16 || data.getUint32(40, true) !== bytes.length - 44)
      return "invalid";
    const length = (bytes.length - 44) / 2;
    if (length > 16e3 * 14.5) return "long";
    const samples = new Int16Array((Math.ceil(length / 320) + 18) * 320);
    let audible = false;
    for (let i = 0; i < length; i++) {
      const sample = data.getInt16(44 + i * 2, true);
      samples[i + 1280] = sample;
      if (Math.abs(sample) > 200) audible = true;
    }
    return audible ? samples : "invalid";
  }
  async function typedAudio(text, signal) {
    if (text.length > messageLimit || !text.trim()) return "请发一条简短的消息。";
    const language = /[A-Za-z]/.test(text) && !/\p{Script=Han}/u.test(text) ? "en-US" : "zh-CN";
    const response = await speech({ op: "speak", text, language }, signal);
    if (signal.aborted) return "已取消。";
    if (!response.ok || !response.data)
      return response.message || "本机没有可用的" + (language === "en-US" ? "英文" : "中文") + "声音。请检查 Windows 语音设置。";
    const bytes = fromBase64(response.data);
    try {
      const data = pcmForTurn(bytes);
      if (data === "long") return "合成后超过 14.5 秒。请分成两句发送，原句没有发出。";
      if (data === "invalid") return "没能合成这句话，请试试输入中文或英文。";
      return data;
    } finally {
      bytes.fill(0);
    }
  }

  // src/activation-contract.ts
  var GET_CODE = "get-activation-code";
  var CHECK_BINDING = "check-device-binding";
  var SHOW_CODE_ONCE = "show-this-device-code-once";
  var VERIFY_ONCE = "check-this-device-binding-once";
  var displayMs = 5 * 60 * 1e3;
  function sixDigits(value) {
    if (typeof value === "string" && /^[0-9]{6}$/.test(value)) return value;
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1e5 && value < 1e6)
      return String(value);
    return void 0;
  }
  function activationReply(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const data = value;
    const { state } = data;
    switch (state) {
      case "code": {
        const code = sixDigits(data.code);
        if (code) return { state, code };
        return;
      }
      case "pending":
      case "bound":
      case "refresh-needed":
      case "not-required":
      case "no-code":
        return { state };
      case "failed":
        if (typeof data.reason === "string" && Object.hasOwn(failures, data.reason))
          return { state, reason: data.reason };
        return;
    }
  }

  // src/ota-client.ts
  function createOtaClient(lifetime, request = (path, options) => fetch(path, options)) {
    async function post(action, marker, signal) {
      const scope = AbortSignal.any([lifetime, signal]);
      scope.throwIfAborted();
      const response = await request("." + OTA_CHANNEL + "/" + action, {
        method: "POST",
        headers: { "x-xiaozhi-ota": marker },
        credentials: "same-origin",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: scope
      });
      scope.throwIfAborted();
      if (!response.ok) throw Error("小智设备接口暂不可用。");
      const data = await response.json();
      scope.throwIfAborted();
      return data;
    }
    async function report(live, signal) {
      const data = await post(live ? OTA_ACTION : OTA_LAST, live ? OTA_CONFIRM : OTA_LAST, signal);
      if (data === null && !live) return null;
      const value = safeReport(data);
      if (!value) throw Error("设备查询结果格式不正确。");
      return value;
    }
    return {
      last: (signal) => report(false, signal),
      check: (signal) => report(true, signal),
      async activation(action, signal) {
        if (action !== GET_CODE && action !== CHECK_BINDING) throw Error("未知的激活操作。");
        const data = await post(action, action === CHECK_BINDING ? VERIFY_ONCE : SHOW_CODE_ONCE, signal);
        const result = activationReply(data);
        if (!result || action === CHECK_BINDING && result.state === "code")
          return { state: "failed", reason: "format" };
        return result;
      }
    };
  }

  // src/audio/playback.ts
  function playbackBus(context, duck) {
    const bus = context.createGain();
    bus.connect(context.destination);
    let reduced = false;
    let release;
    let audibleUntil = 0;
    function set(active) {
      if (reduced === active || context.state === "closed") return;
      reduced = active;
      const now = context.currentTime;
      const gain = bus.gain;
      if (typeof gain.cancelAndHoldAtTime === "function") gain.cancelAndHoldAtTime(now);
      else {
        const value = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(value, now);
      }
      gain.linearRampToValueAtTime(active ? 0.1 : 1, now + (active ? 0.04 : 0.16));
    }
    function restore() {
      audibleUntil = 0;
      clearTimeout(release);
      set(false);
    }
    return {
      context,
      bus,
      restore,
      update(info) {
        if (!duck) return;
        if (info.render) audibleUntil = context.currentTime + 0.24;
        if ((info.early || info.voice) && context.currentTime < audibleUntil) {
          set(true);
          clearTimeout(release);
          release = setTimeout(restore, 520);
        }
      },
      close() {
        clearTimeout(release);
        bus.disconnect();
      }
    };
  }

  // src/audio/input.ts
  function wakeChime(context) {
    if (context.state !== "running") return false;
    try {
      const t = context.currentTime;
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.setValueAtTime(760, t);
      tone.frequency.exponentialRampToValueAtTime(1080, t + 0.064);
      volume.gain.setValueAtTime(0, t);
      volume.gain.linearRampToValueAtTime(0.085, t + 9e-3);
      volume.gain.exponentialRampToValueAtTime(1e-3, t + 0.077);
      volume.gain.linearRampToValueAtTime(0, t + 0.082);
      tone.connect(volume);
      volume.connect(context.destination);
      tone.onended = () => {
        tone.disconnect();
        volume.disconnect();
      };
      tone.start(t);
      tone.stop(t + 0.084);
      return true;
    } catch {
      return false;
    }
  }
  async function capture(signal, receive, lost, settings = { ...defaults }, report) {
    signal.throwIfAborted();
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw Error("浏览器不支持本机录音");
    const context = new AudioContext({ sampleRate: 16e3, latencyHint: "interactive" });
    const playback = playbackBus(context, settings.duck);
    let stream;
    let mic;
    let node;
    const stop = () => {
      playback.close();
      node?.port.close();
      node?.disconnect();
      mic?.disconnect();
      stream?.getTracks().forEach((track) => track.stop());
      if (context.state !== "closed") void context.close().catch(() => {
      });
      signal.removeEventListener("abort", stop);
    };
    signal.addEventListener("abort", stop, { once: true });
    try {
      await context.resume();
      signal.throwIfAborted();
      if (context.sampleRate !== 16e3) throw Error("需要 16 kHz 采样率");
      const url = URL.createObjectURL(new Blob(['/* Generated from TypeScript. Edit src/ only. */\n/*! dsh-xiaozhi-client | https://github.com/geek-old-bai/dsh-xiaozhi-client\n * Original code: Copyright (c) 2026 geek-old-bai. MIT License (see LICENSE).\n * Third-party components retain their own licenses. See THIRD_PARTY_NOTICES.md.\n */\n"use strict";\n(() => {\n  // src/audio/capture.worklet.ts\n  var Frames = class extends AudioWorkletProcessor {\n    frame = new Int16Array(320);\n    ref = new Float32Array(320);\n    offset = 0;\n    first = 0;\n    process(inputs) {\n      const channel = inputs[0]?.[0];\n      if (!channel) return true;\n      const render = inputs[1]?.[0];\n      for (let i = 0; i < channel.length; i++) {\n        if (!this.offset) this.first = currentFrame + i;\n        this.ref[this.offset] = render?.[i] ?? 0;\n        this.frame[this.offset++] = Math.round(Math.max(-1, Math.min(1, channel[i])) * 32767);\n        if (this.offset === this.frame.length) {\n          this.port.postMessage({ pcm: this.frame, ref: this.ref, first: this.first }, [\n            this.frame.buffer,\n            this.ref.buffer\n          ]);\n          this.ref = new Float32Array(320);\n          this.frame = new Int16Array(320);\n          this.offset = 0;\n        }\n      }\n      return true;\n    }\n  };\n  registerProcessor("xiaozhi-frames", Frames);\n})();\n'], { type: "text/javascript" }));
      try {
        await context.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      signal.throwIfAborted();
      stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: constraints(settings)
      });
      signal.throwIfAborted();
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState !== "live") throw new AudioSetupError("没有可用的麦克风音轨。");
      const applied = appliedAudio(settings, track.getSettings?.() ?? {});
      track.addEventListener("ended", lost, { once: true, signal });
      mic = context.createMediaStreamSource(stream);
      node = new AudioWorkletNode(context, "xiaozhi-frames", {
        numberOfInputs: 2,
        numberOfOutputs: 0,
        channelCount: 1
      });
      let silentUntil = 0;
      let firstPacket;
      node.port.onmessage = ({ data }) => {
        const { pcm, ref, first } = data;
        if (signal.aborted || first / 16e3 < silentUntil) {
          pcm.fill(0);
          ref.fill(0);
        } else if (context.currentTime - first / 16e3 > 1.2) {
          pcm.fill(0);
          ref.fill(0);
          lost();
        } else {
          firstPacket?.();
          receive(pcm, ref);
        }
      };
      node.onprocessorerror = lost;
      playback.bus.connect(node, 0, 1);
      mic.connect(node, 0, 0);
      await new Promise((resolve, reject) => {
        const cleanup = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", cancelled);
          firstPacket = void 0;
        };
        const cancelled = () => {
          cleanup();
          reject(signal.reason);
        };
        const timer = setTimeout(() => {
          cleanup();
          reject(new AudioSetupError("麦克风没有送来音频，请检查输入设备后重试。"));
        }, 5e3);
        firstPacket = () => {
          cleanup();
          resolve();
        };
        signal.addEventListener("abort", cancelled, { once: true });
        if (signal.aborted) cancelled();
      });
      signal.throwIfAborted();
      report?.(applied);
      return {
        playback,
        pause(mute) {
          if (signal.aborted) return;
          track.enabled = !mute;
          silentUntil = Math.max(silentUntil, context.currentTime);
        },
        invalidate() {
          silentUntil = Math.max(silentUntil, context.currentTime);
          playback.restore();
        },
        acknowledge() {
          if (signal.aborted || !wakeChime(context)) return;
          silentUntil = context.currentTime + 0.125;
        }
      };
    } catch (e) {
      stop();
      if (settings.echo === "require" && e instanceof DOMException && e.name === "OverconstrainedError")
        throw new AudioSetupError("此音轨无法强制开启回声消除，请改为「尽量开启」。");
      throw e;
    }
  }

  // src/audio/protocol.ts
  function unpack(bytes) {
    const header = new DataView(bytes, 0, 16);
    const parts = [];
    let pos = header.byteLength;
    for (let i = 0; i < 4; i++) {
      const size = header.getUint32(i * 4, true);
      if (!size || pos + size > bytes.byteLength) throw Error("Invalid acoustic asset");
      parts.push(new Uint8Array(bytes, pos, size));
      pos += size;
    }
    if (pos !== bytes.byteLength) throw Error("Invalid acoustic package");
    return parts;
  }

  // src/audio/engine.ts
  async function openBundle(data, digest) {
    if (typeof data !== "string" || data.length > 4e7) throw Error();
    const raw = atob(data);
    const packed = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) packed[i] = raw.charCodeAt(i);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", packed));
    if (Array.from(hash, (n) => n.toString(16).padStart(2, "0")).join("") !== digest)
      throw Error("语音包校验失败");
    const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
    const bytes = await new Response(stream).arrayBuffer();
    const [source] = unpack(bytes);
    return { source, bytes };
  }
  async function runtime(load) {
    if (!load) throw Error("缺少本机语音模块");
    const pack = await load();
    return openBundle(pack?.data, "d3511ccdbcf701ebd26831f0b84f98f4f006af30629ff3d722077743a1ac9b54");
  }
  function requiresEngine(s) {
    return s.vad === "silero" || s.wake === "sherpa" || s.echo === "aec3" || s.voiceprint === "owner" || s.streaming === true;
  }
  function openEngine(signal, config, load, weights, deliver, lost, localPlayback = false) {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      let worker;
      let url = "";
      let ready = false;
      let closed = false;
      let epoch = 0;
      let sent = 0;
      let received = 0;
      let watchdog;
      const pending = /* @__PURE__ */ new Map();
      let nextEmbed = 1;
      const rejectPending = (error) => {
        for (const item of pending.values()) {
          clearTimeout(item.timer);
          item.reject(error);
        }
        pending.clear();
      };
      const revoke = () => {
        if (url) URL.revokeObjectURL(url);
        url = "";
      };
      const dispose = () => {
        if (closed) return;
        closed = true;
        clearTimeout(watchdog);
        rejectPending(new Error("语音引擎已关闭"));
        revoke();
        worker?.terminate();
        worker = void 0;
        signal.removeEventListener("abort", abort);
      };
      const abort = () => {
        dispose();
        reject(signal.reason);
      };
      const fail = (message) => {
        if (closed) return;
        dispose();
        if (!ready) reject(new AudioSetupError(message));
        else lost(message);
      };
      const damaged2 = "离线语音包加载或校验失败，未开启麦克风。请更新完整的小智基础插件后重试。";
      const stopped = "本机语音处理异常，已停止收音。请重新开麦。";
      const slow = "本机语音处理超时，已停止收音。请减少后台负载后再开麦。";
      const post = (value, transfer = []) => {
        if (closed || !worker) return;
        try {
          worker.postMessage(value, transfer);
        } catch {
          fail(ready ? stopped : damaged2);
        }
      };
      const api = {
        reset() {
          epoch++;
          post({ op: "reset" });
        },
        draftStart() {
          post({ op: "draft-start" });
        },
        draftReset() {
          post({ op: "draft-reset" });
        },
        embed(pcm) {
          if (closed || !worker) return Promise.reject(new Error("语音引擎不可用"));
          const target = worker;
          const id = nextEmbed++;
          return new Promise((resolve2, reject2) => {
            const timer = setTimeout(() => {
              const item = pending.get(id);
              if (!item) return;
              pending.delete(id);
              item.reject(new Error("声纹提取超时"));
            }, 2e4);
            pending.set(id, { resolve: resolve2, reject: reject2, timer });
            try {
              const copy = pcm.slice();
              target.postMessage({ op: "embed", id, pcm: copy }, [copy.buffer]);
            } catch {
              clearTimeout(timer);
              pending.delete(id);
              reject2(new Error("声纹请求失败"));
            }
          });
        },
        write(pcm, ref, armed) {
          if (closed || sent - received >= 40) {
            pcm.fill(0);
            fail(slow);
            return;
          }
          if (sent === received) watchdog = setTimeout(() => fail(slow), 1600);
          post({ op: "frame", seq: ++sent, epoch, pcm, ref, armed }, [pcm.buffer, ref.buffer]);
        }
      };
      signal.addEventListener("abort", abort, { once: true });
      watchdog = setTimeout(() => fail("离线语音模型加载超时，未开启麦克风。请重试。"), 2e4);
      const start = async () => {
        const { source, bytes } = await runtime(load);
        if (closed) return;
        url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
        worker = new Worker(url, { name: "xiaozhi-offline-audio" });
        worker.onerror = worker.onmessageerror = () => fail(ready ? stopped : damaged2);
        worker.onmessage = ({ data }) => {
          if (closed) return;
          try {
            if (data.op === "ready" && !ready) {
              ready = true;
              revoke();
              clearTimeout(watchdog);
              resolve(api);
              return;
            }
            if (data.op === "error" && data.reason === "word") {
              fail("离线词表不支持此唤醒词，请改用常用汉字或录入本机短语模板。");
              return;
            }
            if (data.op === "embedding") {
              const item = pending.get(data.id);
              if (item) {
                clearTimeout(item.timer);
                pending.delete(data.id);
                item.resolve(data.embedding);
              }
              return;
            }
            if (data.op === "error" && data.reason === "embed") {
              const item = pending.get(data.id);
              if (item) {
                clearTimeout(item.timer);
                pending.delete(data.id);
                item.reject(new Error("声纹提取失败"));
              }
              return;
            }
            if (!ready || data.op !== "result" || data.seq !== ++received || received > sent || data.pcm.length !== 320)
              throw Error();
            clearTimeout(watchdog);
            if (received < sent) watchdog = setTimeout(() => fail(slow), 1600);
            if (data.epoch !== epoch) data.pcm.fill(0);
            else deliver(data.pcm, data.analysis);
          } catch {
            fail(ready ? stopped : damaged2);
          }
        };
        post({ op: "open", bytes, config, weights, localPlayback }, [
          bytes,
          ...Object.values(weights).map((v) => v.buffer)
        ]);
      };
      void start().catch(() => fail(damaged2));
    });
  }

  // src/audio/catalog.ts
  var kws = "https://modelscope.cn/models/pkufool/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01/resolve/f360c3af05b218887669bf03d69d63042a1cd4e6/";
  function zip(key2, size, hash) {
    const name = key2 === "tokens" ? "tokens.txt" : key2 + "-epoch-12-avg-2-chunk-16-left-64.int8.onnx";
    return { key: key2, name, size, hash, urls: [kws + name] };
  }
  var catalog = {
    silero: {
      id: "silero",
      label: "Silero VAD v6.3",
      parts: [
        {
          key: "vad",
          name: "silero-v63.onnx",
          size: 2204103,
          hash: "f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31",
          urls: [
            "https://raw.githubusercontent.com/snakers4/silero-vad/63d4a2a7bfce8cd9bb39ed8fa0afcb5236d73e01/src/silero_vad/data/silero_vad.onnx",
            "https://modelscope.cn/models/42ailab/Silero-VAD-ONNX/resolve/3488fc0e2f9fcbe3148f31de1978e7c3a7c5fb6a/silero_vad.onnx"
          ]
        }
      ]
    },
    zipformer: {
      id: "zipformer",
      label: "中文 Zipformer INT8",
      parts: [
        zip("encoder", 4807159, "017af32f2c0138f931d05fbc009ee864295e910aff304f77d2f563815fc834fb"),
        zip("decoder", 181025, "fe53b8d6a07bc5373d1770649025a5a985c8fb3dab70323386a1b73aacba0546"),
        zip("joiner", 65208, "431de10b554f134ef8af320feea2db337e641290449a3d3f6cb6e5f5fd2c9c3d"),
        zip("tokens", 1627, "72316508d9119696145abc6f1f8cdc46287535c34e5ce7e595f845cb1499cf2e")
      ]
    },
    speaker: {
      id: "speaker",
      label: "CAM++ 声纹 · 中文",
      parts: [
        {
          key: "speaker",
          name: "3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx",
          size: 28281139,
          hash: "e6af4d4c444f3dab01d991bb9b7d5af98eb979e329f6c8880a19d5553561ed25",
          urls: [
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx"
          ]
        }
      ]
    },
    stream: {
      id: "stream",
      label: "流式 Zipformer · 中文 14M int8",
      parts: [
        {
          key: "streamEncoder",
          name: "encoder-epoch-99-avg-1.int8.onnx",
          size: 21621684,
          hash: "1c556ea57cec304e55ec4b72e52c1cc098bb01476ed7d90f3de939fe126487b1",
          urls: []
        },
        {
          key: "streamDecoder",
          name: "decoder-epoch-99-avg-1.int8.onnx",
          size: 1888682,
          hash: "22f123bb8cba9b38974b3df18a3f45e7081f4985ebb2e075d9f21f618c468bbf",
          urls: []
        },
        {
          key: "streamJoiner",
          name: "joiner-epoch-99-avg-1.int8.onnx",
          size: 1795562,
          hash: "a7cf9d82757bdcf786059454495a9ca95e4bd7347f72473fc08d794475c36169",
          urls: []
        },
        {
          key: "streamTokens",
          name: "tokens.txt",
          size: 48697,
          hash: "8b294db9045d6e5f94647f4c1eec1af4da143a75053c399611444b378ff966ac",
          urls: []
        }
      ]
    }
  };
  var officialZip = {
    id: "zipformer",
    label: "中文 Zipformer INT8",
    parts: [
      {
        ...zip("encoder", 3990821, "4ded45b30961270f2a9a64bede4569b324c36d4f3a772c1b35bb70a244150675"),
        urls: []
      },
      {
        key: "decoder",
        name: "decoder-epoch-12-avg-2-chunk-16-left-64.onnx",
        size: 675349,
        hash: "fb581d6734511676e246e0dff2fea01b31b0913176cb3ca64576dbab0a177774",
        urls: []
      },
      {
        ...zip("joiner", 65242, "f79760052b87239e325f0567c752ad3130b30d92effb847d4307743c20c59a24"),
        urls: []
      },
      { ...catalog.zipformer.parts[3], urls: [] }
    ]
  };
  function variants(id) {
    return id === "zipformer" ? [officialZip, catalog.zipformer] : [catalog[id]];
  }
  var modelSize = (model) => model.parts.reduce((n, p) => n + p.size, 0);
  function selectedModels(settings) {
    const ids = [];
    if (settings.wake === "sherpa") ids.push("silero", "zipformer");
    else if (settings.vad === "silero") ids.push("silero");
    if (settings.voiceprint === "owner") ids.push("speaker");
    if (settings.streaming) ids.push("stream");
    return ids;
  }
  function progressLabel(p) {
    const name = catalog[p.id].label + (p.source ? " · " + p.source : "");
    switch (p.phase) {
      case "checking":
        return "正在检查 " + name;
      case "downloading":
        return "正在下载 " + name + " · " + Math.min(99, Math.floor(100 * p.loaded / p.size)) + "%";
      case "verifying":
        return "正在校验 " + name;
      case "ready":
        return name + " 已就绪";
    }
  }

  // src/audio/zipformer.ts
  var folder = "sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01-mobile";
  var zipArchive = {
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/" + folder + ".tar.bz2",
    folder,
    size: 15292881,
    expanded: 17418240,
    hash: "b812a043aef628a6915f89cb9a94e55f8e87e89ff904b516f822d7e0a3e6de2b"
  };

  // src/audio/stream-asr.ts
  var streamArchive = {
    url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-zh-14M-2023-02-23.tar.bz2",
    size: 74004050,
    hash: "2cbd71b640d9c37d3784f29367333a4577b0398b62e9deeed418170b081cba8b",
    expanded: 81356800
  };

  // src/audio/archive.ts
  async function requestOfficial(signal, mirror = false) {
    if (window !== window.top || !localOrigin(new URL(location.href))) throw Error();
    const options = { signal, cache: "no-store", referrerPolicy: "no-referrer" };
    const result = await fetch("." + MODEL_PATH, {
      ...options,
      method: "POST",
      redirect: "error",
      credentials: "same-origin",
      headers: { "x-xiaozhi-voice": mirror ? MODEL_VAD_TAG : MODEL_TAG }
    });
    if (result.status === 404 || result.status === 405 || result.headers.get("content-type")?.includes("text/html")) {
      await result.body?.cancel();
      return fetch(mirror ? catalog.silero.parts[0].urls[1] : zipArchive.url, {
        ...options,
        credentials: "omit",
        mode: "cors"
      });
    }
    return result;
  }
  async function unpackOfficial(load, archive, signal, kind = "official") {
    signal.throwIfAborted();
    const { bytes } = await runtime(load);
    signal.throwIfAborted();
    const source = unpack(bytes)[3];
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    let worker;
    try {
      const task = worker = new Worker(url, { name: "xiaozhi-zipformer-unpack" });
      return await new Promise((resolve, reject) => {
        const abort = () => reject(signal.reason);
        const done = (data) => {
          signal.removeEventListener("abort", abort);
          if (data && !signal.aborted) resolve(data);
          else reject(Error());
        };
        signal.addEventListener("abort", abort, { once: true });
        task.onmessage = ({ data }) => done(data);
        task.onerror = task.onmessageerror = () => done();
        task.postMessage({ kind, data: new Uint8Array(archive) }, [archive]);
      });
    } finally {
      URL.revokeObjectURL(url);
      worker?.terminate();
    }
  }
  async function relayOrDirect(signal, url, tag) {
    const options = { signal, cache: "no-store", referrerPolicy: "no-referrer" };
    const direct = () => fetch(url, { ...options, credentials: "omit", mode: "cors" });
    if (window !== window.top || !localOrigin(new URL(location.href))) return direct();
    try {
      const result = await fetch("." + MODEL_PATH, {
        ...options,
        method: "POST",
        redirect: "error",
        credentials: "same-origin",
        headers: { "x-xiaozhi-voice": tag }
      });
      if (result.status === 200) return result;
      await result.body?.cancel();
    } catch {
    }
    return direct();
  }
  function requestSpeaker(signal) {
    return relayOrDirect(signal, catalog.speaker.parts[0].urls[0], MODEL_SPEAKER_TAG);
  }
  function requestStream(signal) {
    return relayOrDirect(signal, streamArchive.url, MODEL_STREAM_TAG);
  }

  // src/audio/model-store.ts
  var modelDatabase = "dsh-xiaozhi-client.weights.v1";
  var denied = () => new AudioSetupError("无法使用本机模型缓存，请检查 DSH 的存储权限和可用空间。");
  function indexedModels() {
    let active;
    function open() {
      if (!active) {
        active = new Promise((resolve, reject) => {
          const r = indexedDB.open(modelDatabase, 1);
          let failed = false;
          const timer = setTimeout(fail, 8e3);
          function fail() {
            failed = true;
            clearTimeout(timer);
            reject(denied());
          }
          r.onupgradeneeded = () => {
            r.result.createObjectStore("weights");
          };
          r.onblocked = r.onerror = fail;
          r.onsuccess = () => {
            clearTimeout(timer);
            const db = r.result;
            if (failed) {
              db.close();
              return;
            }
            db.onversionchange = () => {
              db.close();
              active = void 0;
            };
            db.onclose = () => {
              active = void 0;
            };
            resolve(db);
          };
        }).catch(() => {
          active = void 0;
          throw denied();
        });
      }
      return active;
    }
    async function transaction2(mode, make) {
      const db = await open();
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction("weights", mode);
          const r = make(tx.objectStore("weights"));
          tx.oncomplete = () => resolve(r.result);
          tx.onerror = tx.onabort = () => reject(denied());
        });
      } catch {
        throw denied();
      }
    }
    return {
      get: (hash) => transaction2("readonly", (s) => s.get(hash)),
      put: async (hash, data) => {
        await transaction2("readwrite", (s) => s.put(data, hash));
      },
      remove: async (hash) => {
        await transaction2("readwrite", (s) => s.delete(hash));
      }
    };
  }

  // src/audio/models.ts
  async function validWeight(part, bytes) {
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== part.size) return false;
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(hash, (v) => v.toString(16).padStart(2, "0")).join("") === part.hash;
  }
  var damaged = () => new AudioSetupError("模型文件校验失败，已丢弃。请在「语音设置」中重新下载。");
  var unavailable = () => new AudioSetupError("官方和 ModelScope 下载失败。请检查网络，在「语音设置」中重试。");
  async function checkedDownload(part, signal, request, report, timeoutMs = 43e3) {
    const stop = new AbortController();
    const scope = AbortSignal.any([signal, stop.signal, AbortSignal.timeout(timeoutMs)]);
    let idle;
    function progress() {
      clearTimeout(idle);
      idle = setTimeout(() => stop.abort(), 12e3);
    }
    try {
      scope.throwIfAborted();
      report(0);
      progress();
      const response = await request(scope);
      scope.throwIfAborted();
      if (response.status !== 200 || !response.body) throw unavailable();
      const length = response.headers.get("content-length");
      if (length && !response.headers.has("content-encoding") && Number(length) !== part.size) throw damaged();
      const reader = response.body.getReader();
      const bytes = new Uint8Array(part.size);
      let offset = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          scope.throwIfAborted();
          if (done) break;
          if (value.length > part.size - offset) throw damaged();
          if (value.length) progress();
          bytes.set(value, offset);
          offset += value.length;
          report(offset);
        }
      } finally {
        reader.releaseLock();
      }
      if (offset !== part.size || !await validWeight(part, bytes.buffer)) throw damaged();
      scope.throwIfAborted();
      return bytes.buffer;
    } catch (e) {
      signal.throwIfAborted();
      throw e instanceof AudioSetupError ? e : unavailable();
    } finally {
      clearTimeout(idle);
      stop.abort();
    }
  }
  function createModelManager(lifetime, load, options = {}) {
    const store = options.store ?? indexedModels();
    const fetchFile = options.fetchFile ?? ((url, opts) => fetch(url, opts));
    const requestZip = options.archive ?? requestOfficial;
    const requestVoice = options.speaker ?? requestSpeaker;
    const requestStreamAsr = options.stream ?? requestStream;
    const extract = options.extract ?? unpackOfficial;
    const queues = /* @__PURE__ */ new Map();
    function locked(id, signal, action) {
      if (!Object.hasOwn(catalog, id)) throw new AudioSetupError("未知的离线语音模型。");
      const prior = queues.get(id);
      const next = async () => {
        signal.throwIfAborted();
        if (typeof navigator !== "undefined" && navigator.locks) {
          return navigator.locks.request("dsh-xiaozhi-client." + id, { signal }, action);
        }
        return action();
      };
      const task = (prior ?? Promise.resolve()).then(next, next);
      queues.set(id, task);
      const release = () => {
        if (queues.get(id) === task) queues.delete(id);
      };
      void task.then(release, release);
      return task;
    }
    async function cached2(model, signal) {
      const files = {};
      for (const part of model.parts) {
        signal.throwIfAborted();
        const bytes = await store.get(part.hash);
        if (bytes && await validWeight(part, bytes)) files[part.key] = new Uint8Array(bytes);
      }
      return files;
    }
    async function save(part, bytes, scope) {
      scope.throwIfAborted();
      await store.put(part.hash, bytes);
      const saved = await store.get(part.hash);
      if (!await validWeight(part, saved))
        throw new AudioSetupError("本机模型缓存校验失败，请检查磁盘空间后重试。");
    }
    async function collect(id, signal, download, report) {
      return locked(id, signal, async () => {
        const primary = variants(id)[0];
        report?.({ id, phase: "checking", loaded: 0, size: modelSize(primary) });
        const candidates = /* @__PURE__ */ new Map();
        for (const model2 of variants(id)) {
          const files2 = await cached2(model2, signal);
          signal.throwIfAborted();
          if (model2.parts.every((p) => !!files2[p.key])) {
            const size2 = modelSize(model2);
            report?.({ id, phase: "ready", size: size2, loaded: size2 });
            return files2;
          }
          candidates.set(model2, files2);
        }
        if (!download) return;
        const emit = (source2, size2) => {
          let last = "";
          return (phase, loaded) => {
            const tag = phase + Math.floor(100 * loaded / size2);
            if (!signal.aborted && last !== tag) {
              last = tag;
              report?.({ id, source: source2, phase, size: size2, loaded });
            }
          };
        };
        if (id === "zipformer") {
          const update2 = emit("官方", zipArchive.size);
          let unpacked;
          try {
            const data = await checkedDownload(
              zipArchive,
              signal,
              requestZip,
              (n) => update2("downloading", n)
            );
            update2("verifying", zipArchive.size);
            const files2 = await extract(load, data, AbortSignal.any([signal, AbortSignal.timeout(2e4)]));
            for (const part of officialZip.parts) {
              if (!await validWeight(part, files2[part.key]?.buffer)) throw damaged();
            }
            unpacked = files2;
          } catch {
            signal.throwIfAborted();
          }
          if (unpacked) {
            for (const part of officialZip.parts) await save(part, unpacked[part.key].buffer, signal);
            update2("ready", zipArchive.size);
            return unpacked;
          }
        }
        if (id === "stream") {
          const update2 = emit("官方", streamArchive.size);
          let unpacked;
          try {
            const data = await checkedDownload(
              streamArchive,
              signal,
              requestStreamAsr,
              (n) => update2("downloading", n),
              6e5
            );
            update2("verifying", streamArchive.size);
            const files2 = await extract(
              load,
              data,
              AbortSignal.any([signal, AbortSignal.timeout(12e4)]),
              "stream"
            );
            for (const part of catalog.stream.parts) {
              if (!await validWeight(part, files2[part.key]?.buffer)) throw damaged();
            }
            unpacked = files2;
          } catch {
            signal.throwIfAborted();
          }
          if (unpacked) {
            for (const part of catalog.stream.parts) await save(part, unpacked[part.key].buffer, signal);
            update2("ready", streamArchive.size);
            return unpacked;
          }
        }
        const model = catalog[id];
        const files = candidates.get(model);
        const size = modelSize(model);
        const totals = /* @__PURE__ */ new Map();
        for (const p of model.parts) if (files[p.key]) totals.set(p, p.size);
        const total = () => Array.from(totals.values()).reduce((a, b) => a + b, 0);
        const controller = new AbortController();
        const scope = AbortSignal.any([controller.signal, signal]);
        let error;
        let source = id === "silero" || id === "speaker" || id === "stream" ? "官方" : "ModelScope";
        let update = emit(source, size);
        const jobs = model.parts.filter((p) => !files[p.key]).map(async (part) => {
          try {
            for (const [i, url] of part.urls.entries()) {
              scope.throwIfAborted();
              if (i > 0) {
                source = "ModelScope";
                update = emit(source, size);
              }
              let bytes;
              try {
                bytes = await checkedDownload(
                  part,
                  scope,
                  (request) => {
                    if (id === "silero" && i === 1) return requestZip(request, true);
                    if (id === "speaker") return requestVoice(request);
                    return fetchFile(url, {
                      method: "GET",
                      mode: "cors",
                      credentials: "omit",
                      cache: "no-store",
                      referrerPolicy: "no-referrer",
                      signal: request
                    });
                  },
                  (n) => {
                    totals.set(part, n);
                    update("downloading", total());
                  }
                );
              } catch (e) {
                scope.throwIfAborted();
                if (i + 1 === part.urls.length) throw e;
                continue;
              }
              if (total() === size) update("verifying", size);
              await save(part, bytes, scope);
              files[part.key] = new Uint8Array(bytes);
              return;
            }
            throw unavailable();
          } catch (e) {
            if (!controller.signal.aborted) {
              error = e;
              controller.abort();
            }
          }
        });
        await Promise.all(jobs);
        signal.throwIfAborted();
        if (controller.signal.aborted) throw error;
        update("ready", size);
        return files;
      });
    }
    function translate(error, scope) {
      scope.throwIfAborted();
      if (error instanceof AudioSetupError) throw error;
      throw new AudioSetupError("无法准备本机语音模型，请打开「语音设置」检查下载状态。");
    }
    async function ensure(settings, signal, report) {
      const scope = AbortSignal.any([signal, lifetime]);
      const weights = {};
      try {
        for (const id of selectedModels(settings)) {
          Object.assign(weights, await collect(id, scope, true, report));
        }
        scope.throwIfAborted();
        return weights;
      } catch (e) {
        return translate(e, scope);
      }
    }
    const controls = {
      list: () => Object.values(catalog).map((m) => ({
        id: m.id,
        label: m.label,
        size: m.id === "zipformer" ? zipArchive.size : m.id === "stream" ? streamArchive.size : modelSize(m)
      })),
      async ready(id, signal) {
        const scope = AbortSignal.any([signal, lifetime]);
        try {
          return !!await collect(id, scope, false);
        } catch (e) {
          return translate(e, scope);
        }
      },
      async download(id, signal, report) {
        const scope = AbortSignal.any([signal, lifetime]);
        try {
          await collect(id, scope, true, report);
        } catch (e) {
          translate(e, scope);
        }
      },
      async remove(id, signal) {
        const scope = AbortSignal.any([signal, lifetime]);
        try {
          await locked(id, scope, async () => {
            for (const model of variants(id))
              for (const part of model.parts) {
                scope.throwIfAborted();
                await store.remove(part.hash);
              }
          });
        } catch (e) {
          translate(e, scope);
        }
      }
    };
    return { ensure, controls };
  }

  // src/audio/vad.ts
  var frameSize = 320;
  var preRoll = 13;
  var ending = 16;
  var maxFrames = 225;
  var SpeechSegments = class {
    #recent = [];
    #voice = [];
    #hits = 0;
    #gap = 0;
    #strong = 0;
    #noise = 3e-3;
    #hooks;
    #model;
    #start;
    #hold;
    #gain;
    #ending;
    #keyword;
    #quietSpeaker = false;
    #neural;
    #early = 0;
    #recentPlayback = 0;
    constructor(hooks, config = defaults, model, purpose = "voice") {
      this.#hooks = hooks;
      this.#keyword = purpose === "keyword";
      this.#neural = !this.#keyword && config.vad === "silero";
      this.#model = model;
      this.#start = config.onsetMs / 20;
      this.#hold = Math.max(8, this.#start + 1);
      this.#gain = 2 ** ((50 - config.sensitivity) / 32);
      this.#ending = config.endMs / 20 || hooks.endFrames || ending;
    }
    get speaking() {
      return this.#voice.length > 0;
    }
    /** A matched quiet phrase can indicate a distant mic. Adjust the detector
     * for this wake interval only. Never amplify the outgoing audio. */
    setQuietSpeaker(value) {
      this.#quietSpeaker = value;
    }
    /** Takes ownership of each frame. Stream callbacks must copy what they retain. */
    write(pcm, info) {
      if (pcm.length !== frameSize) throw Error("音频帧必须为 20 毫秒");
      if (this.#neural) {
        if (!info) {
          pcm.fill(0);
          throw Error("缺少本机人声检测结果");
        }
        this.#silero(pcm, info);
        return;
      }
      let energy = 0;
      for (const value of pcm) energy += (value / 32768) ** 2;
      const rms = Math.sqrt(energy / frameSize);
      const soft = this.#keyword || this.#quietSpeaker;
      const ambient = soft ? Math.max(26e-4, this.#noise * 2.25) : Math.max(0.0105, this.#noise * 3.4);
      const gate = this.#gain * (this.#model ? 25e-4 : Math.min(0.055, ambient));
      const speech2 = this.#model?.detect(pcm) ?? true;
      if (!this.#voice.length) {
        this.#recent.push(pcm);
        if (this.#recent.length > Math.max(soft ? 18 : preRoll, this.#start + 8))
          this.#recent.shift()?.fill(0);
        this.#hits = speech2 && rms > gate ? this.#hits + 1 : Math.max(0, this.#hits - (soft ? 0.5 : 1));
        if (rms < gate) this.#noise = this.#noise * 0.97 + rms * 0.03;
        if (this.#hits < this.#start) return;
        this.#voice = this.#recent;
        this.#recent = [];
        this.#strong = this.#start;
        this.#hooks.start();
        if (this.#hooks.stream) for (const frame of this.#voice) this.#hooks.stream(frame);
        return;
      }
      this.#voice.push(pcm);
      this.#hooks.stream?.(pcm);
      if (speech2 && rms > gate * 0.73) {
        this.#gap = 0;
        this.#strong++;
        if (this.#strong === this.#hold) this.#hooks.sustained?.();
      } else this.#gap++;
      const end = this.#keyword && this.#voice.length - this.#gap <= 45 ? 27 : this.#ending;
      if (this.#gap < end && this.#voice.length < (this.#hooks.maxFrames ?? maxFrames)) return;
      this.#finish();
    }
    #silero(pcm, info) {
      if (!this.#voice.length) {
        this.#recent.push(pcm);
        if (this.#hooks.preserveBargeIn)
          this.#recentPlayback = info.render ? 85 : Math.max(0, this.#recentPlayback - 1);
        const cap = this.#recentPlayback ? 85 : 45;
        while (this.#recent.length > cap) this.#recent.shift()?.fill(0);
        this.#early = info.early ? Math.min(this.#early + 1, 28) : 0;
        if (!info.voice) return;
        let keep = Math.max(24, this.#early + 17);
        if (this.#recentPlayback) {
          let quiet = 0;
          for (let i = this.#recent.length - keep - 1; i >= 0; i--) {
            if (this.#recent[i].some((v) => Math.abs(v) > 120)) quiet = 0;
            else if (++quiet >= 12) break;
            keep++;
          }
        }
        while (this.#recent.length > keep) this.#recent.shift()?.fill(0);
        this.#voice = this.#recent;
        this.#recent = [];
        this.#strong = this.#hold;
        this.#hooks.start();
        for (const frame of this.#voice) this.#hooks.stream?.(frame);
        this.#hooks.sustained?.();
        return;
      }
      this.#voice.push(pcm);
      const full = this.#voice.length >= (this.#hooks.maxFrames ?? maxFrames);
      if (!info.voice && ++this.#gap < this.#ending && !full) return;
      const from = this.#voice.length - this.#gap - (info.voice ? 1 : 0);
      for (let i = from; i < this.#voice.length; i++) {
        const frame = this.#voice[i];
        if (!info.voice || i < this.#voice.length - 24) frame.fill(0);
        this.#hooks.stream?.(frame);
      }
      this.#gap = 0;
      if (!info.voice || full) this.#finish();
    }
    #finish() {
      const frames = this.#voice;
      if (this.#strong < this.#hold) {
        this.reset();
        this.#hooks.noise();
        return;
      }
      const clip = new Int16Array(frames.length * frameSize);
      for (const [i, frame] of frames.entries()) clip.set(frame, i * frameSize);
      this.reset();
      this.#hooks.utterance(clip);
    }
    reset() {
      for (const frame of this.#recent) frame.fill(0);
      for (const frame of this.#voice) frame.fill(0);
      this.#hits = 0;
      this.#early = 0;
      this.#recentPlayback = 0;
      this.#gap = 0;
      this.#strong = 0;
      this.#recent = [];
      this.#voice = [];
    }
  };

  // src/audio/webrtc.ts
  var cached;
  function embedded() {
    if (!cached) {
      const bytes = Uint8Array.from(atob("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"), (char) => char.charCodeAt(0));
      cached = WebAssembly.compile(bytes).catch((error) => {
        cached = void 0;
        throw error;
      });
    }
    return cached;
  }
  async function createWebRtcVad(mode, module) {
    try {
      let setup2 = function() {
        if (lib.k(vad, 16e3) !== 0 || lib.j(vad, mode) !== 0) throw Error();
      };
      var setup = setup2;
      if (!Number.isInteger(mode) || mode < 0 || mode > 3) throw Error();
      const instance = new WebAssembly.Instance(module ?? await embedded(), {
        a: {
          a: () => {
            throw Error();
          },
          b: () => 0
        }
      });
      const lib = instance.exports;
      lib.d();
      const vad = lib.e(), buf = lib.f(frameSize * 2);
      if (!vad || !buf) throw Error();
      const samples = new Int16Array(lib.c.buffer, buf, frameSize);
      let open = true;
      setup2();
      return {
        detect(frame) {
          if (!open || frame.length !== frameSize) throw Error("VAD 需要连续的 20 毫秒音频");
          samples.set(frame);
          try {
            const active = lib.l(vad, buf, frameSize);
            if (active !== 0 && active !== 1) throw Error("WebRTC VAD 返回错误");
            return active === 1;
          } finally {
            samples.fill(0);
          }
        },
        reset() {
          if (!open) return;
          lib.g(vad);
          setup2();
        },
        close() {
          if (!open) return;
          open = false;
          samples.fill(0);
          lib.h(vad);
          lib.i(buf);
        }
      };
    } catch {
      throw new AudioSetupError("无法加载本机 WebRTC VAD。请检查插件版本，或选择自适应能量检测。");
    }
  }

  // src/audio/template.ts
  var fftSize = 512;
  var windowSize = 400;
  var hop = 160;
  var bands = 26;
  var coefficients = 13;
  var cosine2 = Float64Array.from({ length: fftSize / 2 }, (_, i) => Math.cos(2 * Math.PI * i / fftSize));
  var sine = Float64Array.from(cosine2, (_, i) => Math.sin(2 * Math.PI * i / fftSize));
  var hamming = Float64Array.from(
    { length: windowSize },
    (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (windowSize - 1))
  );
  var slots = Array.from({ length: bands + 2 }, (_, i) => {
    const a = Math.log1p(100 / 700), b = Math.log1p(7600 / 700);
    return Math.round(fftSize * 700 * Math.expm1(a + i * (b - a) / (bands + 1)) / 16e3);
  });
  var dct = Array.from(
    { length: coefficients },
    (_, i) => Float64Array.from({ length: bands }, (_2, j) => Math.cos(Math.PI * (j + 0.5) * (i + 1) / bands))
  );
  function fft(re, im) {
    for (let i = 1, j = 0; i < fftSize; i++) {
      let bit = fftSize / 2;
      while (j & bit) {
        j ^= bit;
        bit >>= 1;
      }
      j ^= bit;
      if (i < j) {
        const v = re[i];
        re[i] = re[j];
        re[j] = v;
      }
    }
    for (let size = 2; size <= fftSize; size *= 2) {
      const half = size / 2;
      for (let i = 0; i < fftSize; i += size)
        for (let k = 0; k < half; k++) {
          const a = i + k, b = a + half, angle = k * fftSize / size;
          const x = cosine2[angle] * re[b] + sine[angle] * im[b], y = cosine2[angle] * im[b] - sine[angle] * re[b];
          re[b] = re[a] - x;
          im[b] = im[a] - y;
          re[a] += x;
          im[a] += y;
        }
    }
  }
  function extractPhrase(pcm) {
    if (pcm.length < 4800 || pcm.length > 8e4) return;
    const frames = Math.floor((pcm.length - windowSize) / hop) + 1;
    const power = Float64Array.from({ length: frames }, (_, i) => {
      let sum = 0;
      for (let j = i * hop; j < i * hop + windowSize; j++) sum += pcm[j] ** 2;
      return sum / windowSize;
    });
    const max = Math.max(...power);
    const floor = Math.max(max * 3e-3, 70 ** 2);
    let from = 0, to = frames - 1;
    while (from < frames && power[from] < floor) from++;
    while (to >= from && power[to] < floor) to--;
    if (to - from < 25 || to - from > 340) return;
    const result = [];
    const re = new Float64Array(fftSize), im = new Float64Array(fftSize), logs = new Float64Array(bands);
    for (let i = from; i <= to; i++) {
      re.fill(0);
      im.fill(0);
      const offset = i * hop;
      for (let j = 0; j < windowSize; j++) {
        const k = offset + j;
        re[j] = hamming[j] * (pcm[k] - 0.97 * (pcm[k - 1] ?? 0));
      }
      fft(re, im);
      for (let j = 0; j <= fftSize / 2; j++) re[j] = re[j] ** 2 + im[j] ** 2;
      for (let j = 0; j < bands; j++) {
        const a = slots[j], b = slots[j + 1], c = slots[j + 2];
        let total = 0;
        for (let k = a; k < b; k++) total += re[k] * (k - a) / (b - a);
        for (let k = b; k < c; k++) total += re[k] * (c - k) / (c - b);
        logs[j] = Math.log(total + max * 0.02);
      }
      const frame = new Float32Array(coefficients + 1);
      for (let k = 0; k < coefficients; k++) {
        for (let j = 0; j < bands; j++) frame[k] += logs[j] * dct[k][j];
        frame[k] *= Math.sqrt(2 / bands);
      }
      frame[coefficients] = Math.log(Math.max(1e-4, power[i] / max));
      result.push(frame);
    }
    for (let k = 0; k <= coefficients; k++) {
      const avg = result.reduce((n, f) => n + f[k], 0) / result.length;
      for (const frame of result) frame[k] -= avg;
    }
    for (const frame of result) {
      const norm = Math.max(0.01, Math.hypot(...frame));
      for (let k = 0; k < frame.length; k++) frame[k] /= norm;
    }
    return result;
  }
  function similarity(a, b) {
    const n = a.length, m = b.length;
    if (n / m < 0.6 || n / m > 1.68) return 0;
    let prev = new Float64Array(m + 1).fill(Infinity);
    let row = new Float64Array(m + 1);
    prev[0] = 0;
    for (let i = 1; i <= n; i++) {
      row.fill(Infinity);
      const center = i * m / n, width = Math.ceil(m * 0.23);
      for (let j = Math.max(1, Math.floor(center - width)); j <= Math.min(m, center + width); j++) {
        let dot = 0;
        for (let k = 0; k < a[i - 1].length; k++) dot += a[i - 1][k] * b[j - 1][k];
        const cost = Math.max(0, 1 - dot) ** 2;
        row[j] = Math.min(prev[j - 1] + 2 * cost, prev[j] + cost + 36e-4, row[j - 1] + cost + 36e-4);
      }
      const last = prev;
      prev = row;
      row = last;
    }
    return Math.max(0, 1 - Math.sqrt(prev[m] / (n + m)));
  }
  var PhraseTemplate = class {
    #model;
    #word = "";
    get word() {
      return this.#word;
    }
    /** Move a tested draft only after the preferences have been written. */
    adopt(source) {
      if (source === this) return;
      if (!source.#model) throw new AudioSetupError("请先录入唤醒词。");
      this.clear();
      this.#word = source.#word;
      this.#model = source.#model;
      source.#word = "";
      source.#model = void 0;
    }
    learn(word, pcm) {
      const model = extractPhrase(pcm);
      if (!model) throw new AudioSetupError("没有录到清楚的短语。请单独说一次唤醒词，再试一次。");
      this.clear();
      this.#model = model;
      this.#word = word;
    }
    match(word, pcm) {
      if (!this.#model || this.#word !== word)
        throw new AudioSetupError("请先在语音设置中录入本次使用的唤醒词。");
      const features = extractPhrase(pcm);
      if (!features) return 0;
      try {
        return similarity(this.#model, features);
      } finally {
        for (const frame of features) frame.fill(0);
      }
    }
    clear() {
      if (this.#model) for (const frame of this.#model) frame.fill(0);
      this.#model = void 0;
      this.#word = "";
    }
  };

  // src/audio/voiceprint-gate.ts
  function createOwnerGate(hooks, embedder, owner, threshold, cancelled) {
    let held;
    let generation = 0;
    let checking;
    const clear = () => {
      generation++;
      checking?.clip.fill(0);
      checking?.frames.forEach((frame) => frame.fill(0));
      checking = void 0;
      if (!held) return;
      for (const frame of held.frames) frame.fill(0);
      held = void 0;
    };
    const wrapped = {
      ...hooks,
      invalidate() {
        clear();
        hooks.invalidate?.();
      },
      // A rejected pre-roll is not a barge-in and cannot stop playback.
      noise: clear,
      start: () => {
        clear();
        held = { frames: [], sustained: false };
      },
      stream: (pcm) => {
        if (held) held.frames.push(pcm.slice());
      },
      sustained: () => {
        if (held) held.sustained = true;
      },
      utterance: (clip) => {
        const current = held;
        held = void 0;
        const revision = ++generation;
        const frames = current?.frames ?? [];
        checking = { clip, frames };
        const drop = (score) => {
          const cause = retryCause(clip, score);
          clip.fill(0);
          frames.forEach((frame) => frame.fill(0));
          if (revision !== generation) return;
          checking = void 0;
          hooks.filtered?.(score, cause);
        };
        const embed = embedder();
        if (!embed) {
          drop();
          return;
        }
        let pending;
        try {
          pending = embed(clip);
        } catch {
          drop();
          return;
        }
        void pending.then((embedding) => {
          if (revision !== generation || cancelled?.() || hooks.blocked?.() || hooks.busy?.()) return drop();
          const seconds = clip.length / 16e3;
          const required = seconds < voiceprintMinimumSeconds ? Math.min(0.95, threshold + 0.1) : threshold;
          const { match, score } = matchOwner(embedding, owner, required);
          if (!match) return drop(score);
          checking = void 0;
          hooks.start();
          frames.forEach((frame) => hooks.stream?.(frame));
          if (current?.sustained) hooks.sustained?.();
          hooks.utterance(clip);
        }).catch(() => drop());
      }
    };
    return { hooks: wrapped, clear };
  }

  // src/audio/connection-tone.ts
  var connectionDuration = 0.224;
  function connectionSamples(rate) {
    const samples = new Float32Array(Math.round(rate * connectionDuration));
    function note(start, frequency, duration, volume) {
      const first = Math.round(start * rate);
      const count = Math.round(duration * rate);
      const fade = Math.round(9e-3 * rate);
      for (let i = 0; i < count && first + i < samples.length; i++) {
        const t = i / rate;
        const env = Math.sin(Math.PI * 0.5 * Math.min(1, i / fade, (count - 1 - i) / (2 * fade))) ** 2;
        const phase = t * 2 * Math.PI * frequency;
        samples[first + i] += volume * env * Math.exp(-2.9 * t / duration) * (Math.sin(phase) + 0.09 * Math.sin(2 * phase));
      }
    }
    note(0, 587.33, 0.128, 0.067);
    note(0.082, 880, 0.142, 0.061);
    return samples;
  }
  function playConnectionTone(output) {
    if (!output || output.context.state !== "running") return false;
    let node;
    try {
      const { context, bus } = output;
      const samples = connectionSamples(context.sampleRate);
      const buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.copyToChannel(samples, 0);
      const source = node = context.createBufferSource();
      source.buffer = buffer;
      source.connect(bus);
      source.onended = () => source.disconnect();
      source.start();
      return true;
    } catch {
      try {
        node?.disconnect();
      } catch {
      }
      return false;
    }
  }

  // src/audio/keyword.ts
  function prepareKeyword(clip) {
    const count = clip.length / frameSize;
    if (count < 14 || !Number.isInteger(count)) return { audio: clip, quiet: false };
    const levels = [];
    let loudest = 0;
    for (let i = 0; i < count; i++) {
      let total = 0;
      for (let j = i * frameSize; j < (i + 1) * frameSize; j++) total += clip[j] * clip[j];
      const level = Math.sqrt(total / frameSize);
      loudest = Math.max(loudest, level);
      levels.push(level);
    }
    const floor = levels.slice(-12).sort((a, b) => a - b)[5];
    const silence = Math.max(24, floor * 1.7, loudest * 0.015);
    const first = levels.findIndex((v) => v > silence);
    const last = levels.findLastIndex((v) => v > silence);
    if (first < 0 || last - first < 6) return { audio: clip, quiet: false };
    let run = 0;
    let dest = 0;
    for (let i = Math.max(0, first - 7); i < Math.min(count, last + 15); i++) {
      if (levels[i] <= silence) run++;
      else {
        if (run >= 9 && i - run > first) dest -= (run - 4) * frameSize;
        run = 0;
      }
      const scale = floor > 20 ? Math.max(0.06, 1 - (floor / Math.max(1, levels[i])) ** 2) : 1;
      for (let j = i * frameSize; j < (i + 1) * frameSize; j++) clip[dest++] = Math.round(clip[j] * scale);
    }
    clip.fill(0, dest);
    const audio = clip.subarray(0, dest);
    let peak = 1;
    for (const value of audio) peak = Math.max(peak, Math.abs(value));
    const gain = Math.min(10, 14800 / peak);
    if (gain > 1) for (let i = 0; i < audio.length; i++) audio[i] = Math.round(audio[i] * gain);
    return { audio, quiet: loudest < 1800 && floor < 200 };
  }

  // src/audio/gate.ts
  var VoiceGate = class {
    playback;
    #waiting = false;
    #heard = 0;
    #listen;
    #keyword;
    #settings;
    #model;
    #check;
    #hooks;
    #key;
    #state;
    #expiry;
    #due = 0;
    #engaged = false;
    #blocked = false;
    #closed = false;
    #announced = false;
    #idle = 0;
    #audible = 0;
    #lastFeedback;
    constructor(settings, hooks, check2, model) {
      this.#settings = { ...settings };
      this.#model = model;
      this.#hooks = hooks;
      this.#check = check2;
      this.#state = settings.wake === "off" ? "off" : "armed";
      this.#listen = new SpeechSegments(
        {
          ...hooks,
          start: () => {
            clearTimeout(this.#expiry);
            hooks.start();
          },
          noise: () => {
            this.#schedule();
            hooks.noise();
          },
          utterance: (clip) => {
            this.#schedule();
            hooks.utterance(clip);
          }
        },
        settings,
        model
      );
      this.#keyword = new SpeechSegments(
        {
          start: () => this.#feedback({ kind: "hearing" }),
          noise: () => this.#feedback({ kind: "short" }),
          maxFrames: 220,
          utterance: (clip) => {
            if (clip.length >= 220 * 320) {
              clip.fill(0);
              this.#feedback({ kind: "long" });
            } else void this.#recognize(clip);
          }
        },
        { ...settings, endMs: 340 },
        model,
        "keyword"
      );
    }
    get state() {
      return this.#state;
    }
    /** Mark this voice connection once, even if it started muted. Subsequent
     * turns, wake transitions and timeouts must not replay a connect cue. */
    connected(audible = true) {
      if (this.#closed || this.#announced) return false;
      this.#announced = true;
      if (!audible || !this.#settings.connectChime || this.#hooks.blocked?.() || this.#hooks.busy?.())
        return false;
      return playConnectionTone(this.playback);
    }
    get speaking() {
      return this.#listen.speaking || this.#keyword.speaking;
    }
    #change(value, detected = false) {
      if (this.#closed || value === this.#state) return;
      this.#state = value;
      this.#idle = this.#audible = 0;
      this.#lastFeedback = void 0;
      this.#hooks.wake?.(value, detected);
    }
    #feedback(value) {
      if (this.#closed || this.#state !== "armed") return;
      this.#idle = this.#audible = 0;
      if (value.kind === this.#lastFeedback) return;
      this.#lastFeedback = value.kind;
      this.#hooks.feedback?.(value);
    }
    #monitor(pcm) {
      if (!this.#hooks.feedback || this.#keyword.speaking) return;
      this.#idle++;
      let sum = 0;
      for (const v of pcm) sum += v * v;
      if (sum > pcm.length * 28 * 28) this.#audible++;
      if (this.#idle >= 75 && this.#audible >= 7) this.#feedback({ kind: "weak" });
      else if (this.#idle >= 300) this.#feedback({ kind: "silent" });
    }
    #open(quiet, detected = true) {
      this.#hooks.invalidate?.();
      this.#heard = 0;
      this.#keyword.reset();
      this.#listen.reset();
      this.#listen.setQuietSpeaker(quiet);
      this.#change("open", detected);
      this.#schedule();
    }
    /** Explicit user action on a live call. Discard all pre-click audio. */
    wakeNow() {
      if (this.#closed || this.#state !== "armed" || this.#hooks.blocked?.() || this.#hooks.busy?.())
        return false;
      this.#model?.reset();
      this.#open(false, false);
      return true;
    }
    /** The local assistant can stay interruptible through a long answer.
     * This never opens a sleeping gate or extends another microphone session. */
    setEngaged(active) {
      if (this.#closed || this.#engaged === active) return;
      this.#engaged = active;
      if (active) clearTimeout(this.#expiry);
      else if (!this.speaking) this.#schedule();
    }
    #schedule() {
      clearTimeout(this.#expiry);
      if (this.#engaged) return;
      if (this.#state !== "open" || this.#closed) return;
      const ms = this.#settings.awakeSeconds * 1e3;
      this.#due = performance.now() + ms;
      this.#expiry = setTimeout(() => this.reset(), ms);
    }
    async #recognize(clip) {
      const key2 = this.#key = new AbortController();
      const erase = () => {
        clip.fill(0);
      };
      key2.signal.addEventListener("abort", erase, { once: true });
      this.#hooks.invalidate?.();
      this.#change("checking");
      try {
        const { audio, quiet } = this.#settings.wake === "windows" ? prepareKeyword(clip) : { audio: clip, quiet: false };
        const score = await this.#check(audio, key2.signal);
        if (this.#closed || key2.signal.aborted || this.#key !== key2) return;
        this.#key = void 0;
        this.#model?.reset();
        if (!Number.isFinite(score) || score < 0 || score > 1) throw Error();
        const blocked = !!this.#hooks.blocked?.();
        if (blocked || score * 100 < this.#settings.threshold) {
          this.#change("armed");
          if (!blocked)
            this.#feedback({
              kind: "miss",
              percent: Math.floor(score * 100),
              required: this.#settings.threshold
            });
          return;
        }
        this.#open(quiet);
      } catch {
        if (!key2.signal.aborted && !this.#closed) {
          this.close();
          this.#hooks.lost("本机唤醒检测不可用，已停止收音。请检查唤醒模型。");
        }
      } finally {
        key2.signal.removeEventListener("abort", erase);
        erase();
      }
    }
    /** Check on both sides of asynchronous local inference. */
    accepts() {
      if (this.#closed) return false;
      if (this.#hooks.blocked?.()) {
        if (!this.#blocked) this.reset();
        this.#blocked = true;
        return false;
      }
      this.#blocked = false;
      if (this.#state === "checking") return false;
      if (this.#hooks.busy?.()) {
        if (!this.#waiting) this.reset(false);
        this.#waiting = true;
        return false;
      }
      this.#waiting = false;
      if (!this.#engaged && this.#state === "open" && !this.#listen.speaking && performance.now() >= this.#due) {
        this.reset();
        return false;
      }
      return true;
    }
    write(pcm, info) {
      if (!this.accepts()) {
        pcm.fill(0);
        return;
      }
      if (this.#state !== "armed") {
        this.#listen.write(pcm, info);
        return;
      }
      if (this.#settings.wake !== "sherpa") {
        this.#monitor(pcm);
        this.#keyword.write(pcm);
        return;
      }
      try {
        if (!info) throw Error("缺少离线唤醒结果");
        if (info.keyword) {
          this.#model?.reset();
          this.#open(false);
        } else if (info.early || info.voice) {
          this.#heard = 37;
          this.#feedback({ kind: "hearing" });
        } else if (this.#heard > 0) {
          if (--this.#heard === 0) this.#feedback({ kind: "different" });
        } else this.#monitor(pcm);
      } finally {
        pcm.fill(0);
      }
    }
    /** An explicit privacy boundary invalidates a pending match and any buffered onset. */
    reset(rearm = true) {
      this.#reset(rearm, false);
    }
    /** Crossing an occlusion must not refresh an existing wake deadline. */
    suspendInput() {
      this.#reset(false, this.#state === "open" && !this.#listen.speaking);
    }
    #reset(rearm, preserveDeadline) {
      if (this.#closed) return;
      this.#hooks.invalidate?.();
      this.#heard = 0;
      this.#key?.abort();
      this.#key = void 0;
      this.#listen.reset();
      this.#keyword.reset();
      this.#model?.reset();
      this.#idle = this.#audible = 0;
      this.#lastFeedback = void 0;
      if (preserveDeadline) return;
      clearTimeout(this.#expiry);
      if (this.#settings.wake !== "off" && (rearm || this.#state === "checking")) this.#change("armed");
      else this.#schedule();
    }
    close() {
      if (this.#closed) return;
      this.#closed = true;
      clearTimeout(this.#expiry);
      this.#key?.abort();
      this.#key = void 0;
      this.#listen.reset();
      this.#keyword.reset();
      this.#model?.close();
    }
  };

  // src/service.ts
  function createXiaozhiService(lifetime, loadAudio) {
    const template = new PhraseTemplate();
    const models = createModelManager(lifetime, loadAudio);
    const observers = /* @__PURE__ */ new Set();
    let active;
    let status = { active: false, wake: "off", word: "", vad: defaults.vad };
    const publish = (changes) => {
      status = { ...status, ...changes };
      for (const fn of observers) fn({ ...status });
    };
    const read2 = () => {
      try {
        return readSettings(window.localStorage);
      } catch {
        throw new AudioSetupError("语音设置读取失败。请先打开语音设置并重新保存。");
      }
    };
    function claim(signal) {
      lifetime.throwIfAborted();
      signal.throwIfAborted();
      if (active) throw new AudioSetupError("已有一个小智面板正在使用麦克风，请先停止收音。");
      const controller = active = new AbortController();
      const scope = AbortSignal.any([signal, controller.signal, lifetime]);
      scope.addEventListener(
        "abort",
        () => {
          if (active !== controller) return;
          active = void 0;
          publish({ active: false, wake: "off", wakeReply: void 0, word: "", feedback: void 0 });
        },
        { once: true }
      );
      return { controller, scope };
    }
    lifetime.addEventListener(
      "abort",
      () => {
        active?.abort();
        template.clear();
        observers.clear();
      },
      { once: true }
    );
    async function openVoice(signal, hooks, mode, surface) {
      const preview = typeof mode === "object" ? mode : void 0;
      const selected = preview ? { ...preview.settings } : read2();
      if (mode === "dictation") selected.wake = "off";
      const wantsStreaming = selected.streaming === true && !preview && mode !== "dictation" && (hooks.companionDraft === true || hooks.localOnly === true) && selected.voiceprint !== "owner" && typeof hooks.partial === "function";
      const settings = { ...selected, streaming: wantsStreaming };
      if (!validSettings(settings)) throw new AudioSetupError("请检查语音参数和唤醒词。");
      const { controller, scope } = claim(signal);
      const hidden = () => document.hidden && !surface?.verified;
      function lost(message, reason) {
        if (scope.aborted) return;
        controller.abort();
        hooks.lost(message, reason);
      }
      try {
        const filterOwner = settings.voiceprint === "owner" && !preview;
        const owner = filterOwner ? await getOwnerVoiceprint() : void 0;
        scope.throwIfAborted();
        if (filterOwner && !owner)
          throw new AudioSetupError("已开启“仅发送已录入说话人”，但还没有录入声纹。请先在语音设置里录入。");
        const retries = retryPrompts();
        const modelPhrase = preview?.draft?.word === settings.word ? preview.draft : template;
        if (settings.wake === "template" && modelPhrase.word !== settings.word)
          throw new AudioSetupError("请在「语音设置」中先录入一次唤醒词。重启后需要重新录入。");
        if (settings.wake === "windows") {
          const info = await speech({ op: "info" }, scope);
          if (!info.recognition)
            throw new AudioSetupError("没有可用的 Windows 普通话识别引擎，请改用本机短语模板。");
        }
        scope.throwIfAborted();
        const model = settings.vad === "webrtc" ? await createWebRtcVad(settings.mode) : void 0;
        if (scope.aborted) {
          model?.close();
          scope.throwIfAborted();
        }
        let device;
        let engine;
        const gateHooks = {
          ...hooks,
          lost,
          blocked: () => hidden() || !!hooks.blocked?.(),
          invalidate: () => {
            engine?.reset();
            device?.invalidate();
            if (wantsStreaming) hooks.partial?.("");
            hooks.invalidate?.();
          },
          start: () => {
            retries.accepted();
            if (wantsStreaming) {
              engine?.draftStart();
              hooks.partial?.("");
            }
            if (status.wakeReply) publish({ wakeReply: void 0 });
            hooks.start();
          },
          noise: () => {
            if (wantsStreaming) {
              engine?.draftReset();
              hooks.partial?.("");
            }
            hooks.noise();
          },
          utterance: (clip) => {
            if (wantsStreaming) {
              engine?.draftReset();
              hooks.partial?.("");
            }
            hooks.utterance(clip);
          },
          wake: (state, detected) => {
            const official = !!(detected && !mode && settings.officialWake && hooks.detect);
            publish({
              wake: state,
              feedback: void 0,
              wakeReply: state === "open" ? official ? "waiting" : "local" : void 0
            });
            hooks.wake?.(state, official);
            if (state !== "open" || scope.aborted) return;
            const progress = (reply) => {
              if (scope.aborted || gate.state !== "open" || gate.speaking || hidden() || hooks.blocked?.() || hooks.busy?.())
                return;
              if (official) publish({ wakeReply: reply });
              if ((reply === "fallback" || reply === "local") && settings.wakeChime) device?.acknowledge();
            };
            if (!official || !hooks.detect?.(settings.word, progress)) progress("local");
          },
          feedback: (value) => {
            if (scope.aborted) return;
            publish({ feedback: value });
            hooks.feedback?.(value);
          },
          filtered: (score, cause) => {
            if (scope.aborted || hidden() || hooks.blocked?.() || hooks.busy?.()) return;
            hooks.filtered?.(score, cause);
            if (cause && hooks.retry) {
              const hint = retries.next(cause);
              if (hint) hooks.retry(hint);
            }
          }
        };
        const ownerGate = filterOwner && owner ? createOwnerGate(
          gateHooks,
          () => engine ? (pcm) => engine.embed(pcm) : void 0,
          owner,
          settings.voiceprintThreshold,
          () => scope.aborted
        ) : void 0;
        const sessionHooks = ownerGate ? ownerGate.hooks : gateHooks;
        const gate = new VoiceGate(
          settings,
          sessionHooks,
          async (clip, cancel) => {
            if (settings.wake === "template") return modelPhrase.match(settings.word, clip);
            const data = toBase64(new Uint8Array(clip.buffer, clip.byteOffset, clip.byteLength));
            clip.fill(0);
            const result = await speech(
              { op: "wake", data, word: settings.word },
              AbortSignal.any([cancel, scope])
            );
            if (!result.ok || result.confidence === void 0) throw Error();
            return result.confidence;
          },
          model
        );
        scope.addEventListener(
          "abort",
          () => {
            ownerGate?.clear();
            gate.close();
          },
          { once: true }
        );
        surface?.bind(
          scope,
          (muted) => {
            device?.pause(muted);
            if (muted) {
              hooks.checkWindow?.();
              gate.suspendInput();
            } else device?.invalidate();
          },
          (reason) => lost("窗口已隐藏或无法核实，已关闭麦克风。", reason)
        );
        document.addEventListener(
          "visibilitychange",
          () => {
            if (device) surface?.change(document.hidden);
            if (document.hidden && !surface?.retained) lost("窗口已隐藏，麦克风已关闭。", "hidden");
          },
          { signal: scope, capture: true }
        );
        if (document.hidden) throw new AudioSetupError("请在可见的 DSH 窗口中开启麦克风。");
        if (requiresEngine(settings)) {
          const weights = await models.ensure(settings, scope, (p) => {
            hooks.modelProgress?.(p);
            hooks.preparing?.(progressLabel(p));
          });
          scope.throwIfAborted();
          hooks.preparing?.("正在启动本机语音引擎…");
          engine = await openEngine(
            scope,
            settings,
            loadAudio,
            weights,
            (frame, info) => {
              if (hidden() || !gate.accepts()) {
                frame.fill(0);
                return;
              }
              device?.playback.update(info);
              gate.write(frame, info);
              if (wantsStreaming && info.partial !== void 0 && gate.speaking && !scope.aborted)
                hooks.partial?.(info.partial);
            },
            lost,
            hooks.preserveBargeIn === true
          );
          scope.throwIfAborted();
        }
        device = await capture(
          scope,
          (frame, ref) => {
            try {
              if (preview) {
                let sum = 0;
                for (const v of frame) sum += v * v;
                preview.level(Math.min(1, Math.sqrt(sum / frame.length) / 8192), gate.speaking);
              }
              if (hidden() || !gate.accepts()) {
                frame.fill(0);
                return;
              }
              if (engine) engine.write(frame, ref, gate.state === "armed");
              else gate.write(frame);
            } catch {
              if (frame.byteLength) frame.fill(0);
              lost("语音检测中断，麦克风已关闭。");
            }
          },
          () => lost(),
          settings,
          (applied) => publish({
            active: true,
            applied,
            wake: gate.state,
            word: settings.word,
            vad: settings.vad,
            feedback: void 0
          })
        );
        scope.throwIfAborted();
        gate.playback = device.playback;
        return gate;
      } catch (error) {
        controller.abort();
        throw error;
      }
    }
    async function speakerEmbeddings(clips, signal, report) {
      lifetime.throwIfAborted();
      signal.throwIfAborted();
      if (active) throw new AudioSetupError("请先关闭麦克风再使用声纹。");
      const cfg = {
        ...read2(),
        vad: "adaptive",
        wake: "off",
        echo: "off",
        duck: false,
        voiceprint: "owner",
        streaming: false
      };
      const weights = await models.ensure(cfg, signal, report);
      const child = new AbortController();
      const scope = AbortSignal.any([signal, child.signal, lifetime]);
      try {
        const engine = await openEngine(
          scope,
          cfg,
          loadAudio,
          weights,
          () => {
          },
          () => {
          }
        );
        const embeddings = [];
        for (const clip of clips) {
          scope.throwIfAborted();
          embeddings.push(normalizeEmbedding(await engine.embed(clip)));
        }
        return embeddings;
      } finally {
        child.abort();
      }
    }
    async function pushToTalk(signal, receive, lost) {
      await openVoice(
        signal,
        {
          lost,
          start() {
          },
          noise() {
          },
          maxFrames: 750,
          stream: receive,
          utterance(clip) {
            clip.fill(0);
          }
        },
        "dictation"
      );
    }
    return {
      callHistory,
      version: clientVersion,
      revision: voiceRevision,
      models: models.controls,
      async prepareVoice(signal, notice) {
        signal.throwIfAborted();
        if (active) throw new AudioSetupError("已有小智面板正在收音，请先关闭麦克风。");
        await models.ensure({ ...read2(), streaming: false }, signal, (p) => notice(progressLabel(p)));
      },
      ota: createOtaClient(lifetime),
      createPort: (onEvent) => new DevicePort(onEvent),
      callCurrent: (events) => {
        const surface = read2().cuaContinue ? desktopWindow() : void 0;
        const call = new OfficialCall(
          (signal, hooks) => openVoice(signal, hooks, void 0, surface),
          events,
          surface
        );
        const stop = () => call.close("", false, "unloaded");
        lifetime.addEventListener("abort", stop, { once: true });
        call.signal.addEventListener("abort", () => lifetime.removeEventListener("abort", stop), {
          once: true
        });
        return call;
      },
      Downlink,
      Uplink,
      typedAudio,
      invoke,
      checkVoiceRoutes,
      companionModels,
      askCompanion,
      speech,
      openVoice: (signal, hooks, mode) => openVoice(signal, hooks, mode),
      pushToTalk,
      defaults: { ...defaults },
      readSettings: read2,
      saveSettings(value, draft) {
        lifetime.throwIfAborted();
        if (active) throw new AudioSetupError("请先结束麦克风测试。");
        const selected = draft?.word === value.word ? draft : template;
        if (value.wake === "template" && selected.word !== value.word)
          throw new AudioSetupError("请先录入与所填唤醒词对应的短语模板。");
        writeSettings(window.localStorage, value);
        if (value.wake === "template") template.adopt(selected);
        else template.clear();
      },
      message(error) {
        return error instanceof AudioSetupError ? error.message : void 0;
      },
      voiceprint: {
        owner: () => getOwnerVoiceprint(),
        remove: () => removeOwnerVoiceprint(),
        async enroll(name, clips, signal, report) {
          if (!clips.length) throw new AudioSetupError("请先说几段话再保存声纹。");
          try {
            for (const clip of clips) {
              if (clip.length < 16e3 * voiceprintMinimumSeconds)
                throw new AudioSetupError("录音太短，请每段说 2 至 5 秒。");
            }
            const embeddings = await speakerEmbeddings(clips, signal, report);
            return await saveOwnerVoiceprint(name, embeddings);
          } finally {
            for (const clip of clips) clip.fill(0);
          }
        },
        /** Compare one clip with the enrolled owner without changing any state. */
        async score(clips, signal) {
          if (!clips.length) throw new AudioSetupError("请先说一句话再测试声纹。");
          const owner = await getOwnerVoiceprint();
          if (!owner) throw new AudioSetupError("还没有录入声纹，请先录入。");
          try {
            const [embedding] = await speakerEmbeddings(clips, signal);
            return matchOwner(embedding, owner, 0).score;
          } finally {
            for (const clip of clips) clip.fill(0);
          }
        }
      },
      observe(fn, signal) {
        if (signal.aborted || lifetime.aborted) return;
        observers.add(fn);
        signal.addEventListener("abort", () => observers.delete(fn), { once: true });
        fn({ ...status });
      },
      templateWord: () => template.word,
      forgetTemplate() {
        if (active) throw new AudioSetupError("请先关闭麦克风。");
        template.clear();
      },
      learn(value, clip) {
        lifetime.throwIfAborted();
        if (!validSettings(value) || value.wake !== "template")
          throw new AudioSetupError("请先选择本机短语模板并填写唤醒词。");
        const draft = new PhraseTemplate();
        draft.learn(value.word, clip);
        return draft;
      }
    };
  }

  // src/client.ts
  window.__ModuleLoader__.load({
    id: package_default.name,
    factory(require2) {
      return {
        inject: [],
        apply(ctx) {
          const lifetime = new AbortController();
          ctx.effect(() => () => lifetime.abort(), "Xiaozhi: release voice front-end");
          ctx.provide(
            "xiaozhiClient",
            createXiaozhiService(lifetime.signal, async () => require2?.async?.("./client.speech060.js"))
          );
        }
      };
    }
  });
})();
