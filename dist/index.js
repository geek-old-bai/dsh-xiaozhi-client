/* Generated from TypeScript. Edit src/ only. */
/*! dsh-xiaozhi-client | https://github.com/geek-old-bai/dsh-xiaozhi-client
 * Original code: Copyright (c) 2026 geek-old-bai. MIT License (see LICENSE).
 * Third-party components retain their own licenses. See THIRD_PARTY_NOTICES.md.
 */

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

// src/official-contract.ts
var OFFICIAL_OTA = "https://api.tenclass.net/xiaozhi/ota/";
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
var maxSpeechBody = 642e3;
var maxDeviceBody = 8192;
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

// src/mcp/registry.ts
var deviceStatus = {
  name: "self.get_device_status",
  description: "查询小智本机连接状态和当前通话音频格式。",
  inputSchema: { type: "object", properties: {}, additionalProperties: false }
};
var validName = (name2) => /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(name2) && !Object.hasOwn(Object.prototype, name2) && name2 !== "prototype";
var validText = (text, n) => typeof text === "string" && text.trim() && text.length <= n && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text);
var keys = (obj, allowed) => Object.keys(obj).every((k) => allowed.includes(k));
function scalar(type, v) {
  if (type === "integer") return Number.isSafeInteger(v);
  if (type === "number") return Number.isFinite(v);
  if (type === "boolean") return typeof v === "boolean";
  return type === "string" && typeof v === "string" && v.length <= 2048;
}
function validate(tool) {
  const fail = () => {
    throw new TypeError("Invalid MCP tool definition");
  };
  if (!isRecord(tool) || !keys(tool, ["name", "description", "inputSchema"]) || typeof tool.name !== "string" || !validName(tool.name) || tool.name.startsWith("self.") || !validText(tool.description, 512) || !isRecord(tool.inputSchema))
    fail();
  const schema = tool.inputSchema;
  const { properties, required: required2 = [] } = schema;
  if (!keys(schema, ["type", "properties", "required", "additionalProperties"]) || schema.type !== "object" || schema.additionalProperties !== void 0 && schema.additionalProperties !== false || !isRecord(properties) || Object.keys(properties).length > 16 || !Array.isArray(required2) || new Set(required2).size !== required2.length || required2.some((k) => typeof k !== "string" || !Object.hasOwn(properties, k)))
    fail();
  for (const [name2, field] of Object.entries(properties)) {
    const choices = field?.enum;
    if (!validName(name2) || !isRecord(field) || !keys(field, ["description", "type", "enum"]) || !["string", "integer", "number", "boolean"].includes(field.type) || field.description !== void 0 && !validText(field.description, 256) || choices !== void 0 && (!Array.isArray(choices) || !choices.length || choices.length > 32 || choices.some((v) => !scalar(field.type, v))))
      fail();
  }
  schema.additionalProperties = false;
  if (Buffer.byteLength(JSON.stringify(tool)) > 4096) fail();
}
function parseArguments(tool, args) {
  if (!isRecord(args)) return;
  const { properties, required: required2 = [] } = tool.inputSchema;
  if (required2.some((k) => !Object.hasOwn(args, k))) return;
  const values2 = /* @__PURE__ */ Object.create(null);
  for (const [name2, v] of Object.entries(args)) {
    if (!Object.hasOwn(properties, name2)) return;
    const field = properties[name2];
    if (!scalar(field.type, v) || field.enum && !field.enum.includes(v)) return;
    values2[name2] = v;
  }
  return Object.freeze(values2);
}
var McpRegistry = class {
  #tools = /* @__PURE__ */ new Map();
  #closed = false;
  constructor(lifetime) {
    if (lifetime?.aborted) this.#closed = true;
    else
      lifetime?.addEventListener(
        "abort",
        () => {
          this.#closed = true;
          const entries = [...this.#tools.values()];
          this.#tools.clear();
          for (const entry2 of entries) entry2.lifetime.abort();
        },
        { once: true }
      );
  }
  api = Object.freeze({
    registerTool: (definition, handler) => {
      if (this.#closed) throw Error("MCP registry closed");
      const tool = structuredClone(definition);
      validate(tool);
      if (typeof handler !== "function" || this.#tools.has(tool.name) || this.#tools.size >= 31)
        throw Error("Duplicate or invalid MCP tool, or registry full");
      const entry2 = { tool, handler, lifetime: new AbortController() };
      this.#tools.set(tool.name, entry2);
      return () => {
        if (this.#tools.get(tool.name) !== entry2) return;
        this.#tools.delete(tool.name);
        entry2.lifetime.abort();
      };
    }
  });
  list() {
    return Array.from(this.#tools.values(), (e) => structuredClone(e.tool));
  }
  get(name2) {
    return this.#tools.get(name2);
  }
};

// src/device/socket.ts
import WebSocket from "ws";

// src/mcp/device.ts
var legacy = "2024-11-05";
var modern = "2026-07-28";
var key = "io.modelcontextprotocol/";
var versions = [modern, legacy];
var info = { name: package_default.name, version: clientVersion };
var turnLimit = 12;
var DeviceMcp = class {
  #write;
  #emit;
  #id;
  #registry;
  #format;
  #listed = /* @__PURE__ */ new Map();
  #pending = /* @__PURE__ */ new Map();
  #used = /* @__PURE__ */ new Set();
  #seen = /* @__PURE__ */ new Set();
  #open = false;
  #listening = false;
  #closed = false;
  constructor(id, registry, format, write, emit) {
    this.#id = id;
    this.#registry = registry;
    this.#format = format;
    this.#write = write;
    this.#emit = emit;
  }
  listen() {
    this.end();
    this.#listening = true;
    this.#used.clear();
  }
  finish() {
    this.#open = this.#listening;
    this.#listening = false;
  }
  end() {
    this.#listening = this.#open = false;
    for (const controller of this.#pending.values()) controller.abort();
  }
  close() {
    this.#closed = true;
    this.end();
    this.#listed.clear();
    this.#seen.clear();
  }
  #send(id, packet) {
    if (!this.#closed)
      this.#write(
        JSON.stringify({ session_id: this.#id, type: "mcp", payload: { jsonrpc: "2.0", id, ...packet } })
      );
  }
  #error(id, code, message, data) {
    this.#send(id, { error: { code, message, ...data ? { data } : {} } });
  }
  #ok(id, newer, result, cache = false) {
    this.#send(id, {
      result: newer ? {
        ...result,
        resultType: "complete",
        _meta: { [key + "serverInfo"]: info },
        ...cache ? { ttlMs: 6e4, cacheScope: "private" } : {}
      } : result
    });
  }
  #result(id, newer, text, isError = false) {
    this.#ok(id, newer, { content: [{ type: "text", text }], isError });
  }
  receive(message) {
    if (this.#closed || message.session_id != null && message.session_id !== this.#id) return;
    const p = message.payload;
    if (!isRecord(p)) return this.#error(null, -32600, "Invalid Request");
    const { id, method } = p;
    if (id === void 0) {
      if (p.jsonrpc === "2.0" && method === "notifications/cancelled" && isRecord(p.params)) {
        const request2 = p.params.requestId;
        if (typeof request2 === "string" || typeof request2 === "number") this.#pending.get(request2)?.abort();
      }
      return;
    }
    if (!(typeof id === "string" && id.length <= 128 || typeof id === "number" && Number.isSafeInteger(id)) || p.jsonrpc !== "2.0" || typeof method !== "string")
      return this.#error(null, -32600, "Invalid Request");
    const invalid = () => this.#error(id, -32602, "Invalid params");
    const params = p.params === void 0 ? {} : p.params;
    if (!isRecord(params)) return invalid();
    const meta = params._meta;
    if (meta !== void 0 && !isRecord(meta)) return invalid();
    const version = meta?.[key + "protocolVersion"];
    const newer = method === "server/discover" || version !== void 0 || meta?.[key + "clientCapabilities"] !== void 0 || meta?.[key + "clientInfo"] !== void 0;
    if (newer) {
      if (typeof version !== "string" || version.length > 40) return invalid();
      if (version !== modern)
        return this.#error(id, -32022, "Unsupported protocol version", {
          supported: versions,
          requested: version
        });
      const client = meta?.[key + "clientInfo"];
      if (!isRecord(meta?.[key + "clientCapabilities"]) || client !== void 0 && (!isRecord(client) || typeof client.name !== "string" || typeof client.version !== "string"))
        return invalid();
    }
    if (method === "initialize" && !newer)
      return this.#ok(id, false, { protocolVersion: legacy, serverInfo: info, capabilities: { tools: {} } });
    if (method === "server/discover")
      return this.#ok(id, true, { supportedVersions: versions, capabilities: { tools: {} } }, true);
    if (method === "ping") return this.#ok(id, newer, {});
    if (method === "tools/list") {
      if (params.cursor !== void 0 && params.cursor !== "" || params.withUserTools !== void 0 && typeof params.withUserTools !== "boolean")
        return invalid();
      const tools = this.#registry.list();
      this.#listed.clear();
      for (const tool of tools) this.#listed.set(tool.name, this.#registry.get(tool.name).lifetime.signal);
      tools.unshift(deviceStatus);
      this.#ok(id, newer, { tools });
      this.#emit({ type: "catalog", count: tools.length });
      return;
    }
    if (method !== "tools/call") return this.#error(id, -32601, "Method not found");
    const { name: name2, arguments: args = {} } = params;
    if (typeof name2 !== "string" || this.#pending.has(id)) return invalid();
    if (name2 === deviceStatus.name) {
      if (!parseArguments(deviceStatus, args)) return invalid();
      const { sampleRate, frameMs } = this.#format;
      return this.#result(id, newer, JSON.stringify({ connected: true, audio: { sampleRate, frameMs } }));
    }
    const entry2 = this.#registry.get(name2);
    if (!entry2 || this.#listed.get(name2) !== entry2.lifetime.signal) return invalid();
    const values2 = parseArguments(entry2.tool, args);
    if (!values2) return invalid();
    if (!this.#open || this.#seen.has(id) || this.#seen.size >= 256 || this.#used.has(name2) || this.#used.size >= turnLimit)
      return this.#error(id, -32602, "Inactive or duplicate request");
    this.#seen.add(id);
    this.#used.add(name2);
    const cancel = new AbortController();
    const signal = AbortSignal.any([cancel.signal, entry2.lifetime.signal]);
    this.#pending.set(id, cancel);
    const timeout = setTimeout(() => cancel.abort(), 5e3).unref();
    const settle = (value) => {
      if (this.#pending.get(id) !== cancel) return;
      this.#pending.delete(id);
      clearTimeout(timeout);
      signal.removeEventListener("abort", stop);
      try {
        if (typeof value === "string" && value.trim() && value.length <= 2048 && !signal.aborted)
          this.#result(id, newer, value);
        else this.#result(id, newer, "Tool unavailable", true);
      } catch {
        this.close();
      }
    };
    const stop = () => settle();
    signal.addEventListener("abort", stop, { once: true });
    try {
      const handler = entry2.handler;
      void Promise.resolve(handler(values2, { signal })).then(settle, stop);
    } catch {
      stop();
    }
  }
};

// src/official.ts
import https from "node:https";
import { lstatSync as lstatSync2, readFileSync as readFileSync3, writeFileSync as writeFileSync3, renameSync, unlinkSync as unlinkSync2 } from "node:fs";
import { join as join4 } from "node:path";
import { randomUUID as randomUUID3 } from "node:crypto";

// src/storage.ts
import { homedir } from "node:os";
import { join } from "node:path";
function storage(kind) {
  return join(process.env.DSH_HOME || join(homedir(), ".dsh"), "dsh-xiaozhi-client", kind);
}

// src/device/lease.ts
import { lstatSync, readFileSync as readFileSync2, writeFileSync as writeFileSync2, unlinkSync } from "node:fs";
import { randomUUID as randomUUID2 } from "node:crypto";
import { join as join3 } from "node:path";

// src/device/bootstrap.ts
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { request } from "node:http";
import { join as join2 } from "node:path";
var DeviceError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.code = code;
  }
};
function ensure(ok, code, message) {
  if (!ok) throw new DeviceError(code, message);
}
function record(value) {
  ensure(value && typeof value === "object" && !Array.isArray(value), "PROFILE", "配置或报文格式不正确");
  return value;
}
function newIdentity() {
  const bytes = randomBytes(5).toString("hex").match(/../g);
  return { deviceId: ["02", ...bytes].join(":").toUpperCase(), clientId: randomUUID() };
}
function checkedIdentity(value) {
  const { deviceId, clientId } = record(value);
  ensure(
    typeof deviceId === "string" && /^02(?::[0-9A-F]{2}){5}$/.test(deviceId) && typeof clientId === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(clientId),
    "IDENTITY",
    "本机模拟设备标识无效"
  );
  return { deviceId, clientId };
}
function loadIdentity(home) {
  mkdirSync(home, { recursive: true });
  const file = join2(home, "simulated-device.json");
  try {
    writeFileSync(file, JSON.stringify(newIdentity()), { flag: "wx", mode: 384 });
  } catch (e) {
    if (e.code !== "EEXIST")
      throw new DeviceError("IDENTITY", "创建模拟设备失败");
  }
  try {
    return checkedIdentity(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    throw new DeviceError("IDENTITY", "读取本机模拟设备标识失败");
  }
}
function localAddress(raw, kind) {
  const parts = typeof raw === "string" && /^(http|ws):\/\/(localhost|127\.0\.0\.1|\[::1\])(?::([1-9]\d{0,4}))?(\/xiaozhi\/(?:ota|v1)\/?)$/.exec(
    raw
  );
  ensure(
    parts && Number(parts[3] || 80) <= 65535 && parts[1] === (kind === "ota" ? "http" : "ws") && parts[4].replace(/\/$/, "") === (kind === "ota" ? "/xiaozhi/ota" : "/xiaozhi/v1"),
    "LOCAL",
    "仅支持本机回环地址及小智协议路径"
  );
  const hostname = parts[2] === "[::1]" ? "::1" : "127.0.0.1";
  const port = Number(parts[3] || 80);
  return {
    hostname,
    port,
    path: parts[4],
    url: parts[1] + "://" + (hostname === "::1" ? "[::1]" : hostname) + ":" + port + parts[4]
  };
}
function otaPacket(identity) {
  const { deviceId, clientId } = checkedIdentity(identity);
  return {
    headers: {
      "Device-Id": deviceId,
      "Client-Id": clientId,
      "Activation-Version": "1",
      "User-Agent": "xiaozhi-desktop/1.0.0",
      "Content-Type": "application/json",
      "Accept-Language": "zh-CN"
    },
    body: {
      version: 2,
      language: "zh-CN",
      mac_address: deviceId,
      uuid: clientId,
      chip_model_name: "esp32s3",
      application: { name: "xiaozhi-desktop", version: "1.0.0" },
      board: { type: "xiaozhi-local" }
    }
  };
}
function readConfig(value, target) {
  const ota = localAddress(target.ota, "ota");
  const cfg = record(value);
  ensure(cfg.activation == null, "ACTIVATION", "此服务要求激活，请先完成设备配置");
  ensure(cfg.mqtt == null || cfg.websocket != null, "MQTT", "本地版只支持 WebSocket");
  const ws = record(cfg.websocket);
  const address = localAddress(ws.url, "ws");
  ensure(
    ota.hostname === address.hostname && address.port === (target.wsPort ?? ota.port),
    "ORIGIN",
    "返回的 WebSocket 地址与指定的本机端口不匹配"
  );
  ensure(ws.version == null || ws.version === 1, "VERSION", "仅支持 WebSocket 协议 v1");
  const token = ws.token ?? "";
  ensure(
    typeof token === "string" && /^(?:Bearer )?[\x21-\x7E]{0,2048}$/.test(token),
    "TOKEN",
    "认证信息无效"
  );
  return { url: address.url, token };
}
async function bootstrap(target, identity, signal) {
  const { hostname, port, path } = localAddress(target.ota, "ota");
  const data = otaPacket(identity);
  const body = Buffer.from(JSON.stringify(data.body));
  const timer = AbortSignal.timeout(4500);
  const config = await new Promise((resolve2, reject2) => {
    const fail = () => reject2(
      new DeviceError(
        signal.aborted ? "CANCELLED" : "OTA",
        signal.aborted ? "连接已取消" : timer.aborted ? "本机 OTA 响应超时" : "无法连接本机 OTA，请检查端口"
      )
    );
    const req = request(
      {
        hostname,
        port,
        path,
        method: "POST",
        agent: false,
        signal: AbortSignal.any([timer, signal]),
        headers: { ...data.headers, "Content-Length": body.length }
      },
      async (response) => {
        try {
          ensure(
            response.statusCode === 200 && /^application\/json\b/i.test(response.headers["content-type"] ?? ""),
            "STATUS",
            "本机 OTA 未返回有效配置"
          );
          let size = 0;
          const parts = [];
          for await (const part of response) {
            size += part.length;
            ensure(size <= 16384, "SIZE", "OTA 配置过大");
            parts.push(part);
          }
          resolve2(JSON.parse(Buffer.concat(parts).toString("utf8")));
        } catch (error) {
          reject2(error instanceof DeviceError ? error : new DeviceError("PROFILE", "无法读取 OTA 配置"));
        } finally {
          response.destroy();
        }
      }
    );
    req.on("error", fail);
    req.end(body);
  });
  ensure(!signal.aborted, "CANCELLED", "连接已取消");
  return readConfig(config, target);
}

// src/device/lease.ts
var busy = () => new DeviceError("IN_USE", "这台小智正在另一处通话。请先在原窗口结束通话，再回来连接。");
var problem = () => new DeviceError("LEASE", "无法检查本机小智的通话状态。请检查设备配置目录的写入权限。");
function read(file) {
  const info2 = lstatSync(file);
  if (!info2.isFile() || info2.isSymbolicLink() || info2.size > 96) throw problem();
  return readFileSync2(file, "utf8");
}
function stale(ticket) {
  const match = /^([1-9][0-9]{0,9}) [0-9a-f-]{36}$/.exec(ticket);
  if (!match) return false;
  const pid = Number(match[1]);
  if (pid > 2147483647) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    return e.code === "ESRCH";
  }
}
function claimDevice(directory) {
  const file = join3(directory, "voice-session.claim");
  const ticket = process.pid + " " + randomUUID2();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeFileSync2(file, ticket, { flag: "wx", mode: 384 });
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        process.off("exit", release);
        try {
          if (read(file) === ticket) unlinkSync(file);
        } catch {
        }
      };
      process.once("exit", release);
      return release;
    } catch (e) {
      if (e.code !== "EEXIST") throw problem();
      try {
        const previous = read(file);
        if (!stale(previous)) throw busy();
        if (read(file) === previous) unlinkSync(file);
      } catch (reason) {
        if (reason instanceof DeviceError) throw reason;
        if (reason.code !== "ENOENT") throw problem();
      }
    }
  }
  throw busy();
}

// src/activation-contract.ts
var GET_CODE = "get-activation-code";
var CHECK_BINDING = "check-device-binding";
var SHOW_CODE_ONCE = "show-this-device-code-once";
var VERIFY_ONCE = "check-this-device-binding-once";
var displayMs = 5 * 60 * 1e3;
var refreshMs = 15e3;
var verifyMs = 3e3;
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

// src/official.ts
var identityHome = storage("official");
var maxBytes = 64 * 1024;
var timeoutMs = 12e3;
function officialPacket(identity, tools = false) {
  const { headers, body } = otaPacket(identity);
  return {
    headers: { ...headers, Accept: "application/json" },
    body: {
      ...body,
      board: { type: "xiaozhi-desktop", name: "xiaozhi-desktop", mac: body.mac_address },
      protocol: {
        features: { mcp: tools, mcp_20260728: tools, udp_probe: false, aec: false, glyph_push: false }
      }
    }
  };
}
function object(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : void 0;
}
function present(value) {
  return typeof value === "string" && value.trim().length > 0;
}
function projectConfig(payload) {
  const cfg = object(payload);
  if (!cfg) return;
  const activation = object(cfg.activation);
  const mqtt = object(cfg.mqtt);
  const ws = object(cfg.websocket);
  const firmware = object(cfg.firmware);
  const time = object(cfg.server_time)?.timestamp;
  const hasTime = typeof time === "number" && Number.isFinite(time) && time > 0;
  const hasCode = present(activation?.code) || typeof activation?.code === "number" && Number.isSafeInteger(activation.code) && activation.code > 0;
  const hasChallenge = present(activation?.challenge);
  const hasFirmware = present(firmware?.version) || present(firmware?.url);
  let websocket = ws ? "incomplete" : "absent";
  if (present(ws?.url) && URL.canParse(ws.url)) {
    const url = new URL(ws.url);
    if (url.hostname && !url.username && !url.password && (url.protocol === "wss:" || url.protocol === "ws:"))
      websocket = url.protocol === "wss:" ? "wss" : "ws";
  }
  if (!hasCode && !hasChallenge && !present(activation?.message) && !hasFirmware && !hasTime && !present(mqtt?.endpoint) && !["wss", "ws"].includes(websocket))
    return;
  return {
    activation: hasCode ? "code" : hasChallenge ? "challenge" : activation ? "required" : "none",
    mqtt: !mqtt ? "absent" : present(mqtt.endpoint) ? "available" : "incomplete",
    websocket,
    firmware: !hasFirmware ? "absent" : present(firmware?.url) ? "offered" : "no-download",
    serverTime: hasTime
  };
}
function responseFailure(status) {
  if (status >= 300 && status < 400) return "redirect";
  if (status === 429) return "rate";
  return status === 200 ? void 0 : "refused";
}
function connectionFailure(error) {
  const code = String(object(error)?.code ?? "");
  if (/^(?:ENOTFOUND|EAI_AGAIN)$/.test(code)) return "dns";
  if (/CERT|TLS|SSL|SELF_SIGNED/.test(code)) return "tls";
  if (code === "ETIMEDOUT") return "timeout";
  return "offline";
}
var QueryError = class extends Error {
  reason;
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
};
async function readJson(body, type) {
  if (!/^application\/(?:json|[a-z0-9.+-]+\+json)(?:\s*;|$)/i.test(type ?? ""))
    throw new QueryError("format");
  const chunks = [];
  let length = 0;
  for await (const chunk of body) {
    length += chunk.byteLength;
    if (length > maxBytes) throw new QueryError("size");
    chunks.push(chunk);
  }
  let payload;
  try {
    payload = JSON.parse(
      Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, "")
    );
  } catch {
    throw new QueryError("format");
  }
  return payload;
}
async function readOfficialBody(body, type, capture) {
  const payload = await readJson(body, type);
  const config = projectConfig(payload);
  if (!config) throw new QueryError("format");
  if (capture) {
    const activation = object(object(payload)?.activation);
    capture({ code: sixDigits(activation?.code), hasChallenge: present(activation?.challenge) });
  }
  return config;
}
function post(identity, signal, kind, parse, tools = false) {
  const packet = officialPacket(identity, tools);
  const bytes = Buffer.from(kind === "config" ? JSON.stringify(packet.body) : "{}");
  return new Promise((resolve2, reject2) => {
    const req = https.request(
      kind === "config" ? OFFICIAL_OTA : OFFICIAL_OTA + "activate",
      {
        method: "POST",
        agent: false,
        signal,
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
        headers: { ...packet.headers, "Content-Length": bytes.length }
      },
      async (response) => {
        try {
          resolve2(await parse(response, response.statusCode ?? 0));
        } catch (e) {
          reject2(e);
        } finally {
          response.destroy();
        }
      }
    );
    req.on("error", reject2);
    req.end(bytes);
  });
}
function reasonFor(error, signal, timeout) {
  if (signal.aborted) return "cancelled";
  if (timeout.aborted) return "timeout";
  return error instanceof QueryError ? error.reason : connectionFailure(error);
}
function requiredIdentity(home, expected) {
  try {
    const identity = loadIdentity(home);
    if (expected && (expected.deviceId !== identity.deviceId || expected.clientId !== identity.clientId))
      throw new Error();
    return identity;
  } catch {
    throw new QueryError("identity");
  }
}
function officialIdentity() {
  return requiredIdentity(identityHome);
}
var claimOfficialDevice = () => claimDevice(identityHome);
function officialVoiceConfig(value) {
  const config = object(value);
  ensure(config, "PROFILE", "官方语音配置无效");
  ensure(config.activation == null, "ACTIVATION", "设备待激活，请先在「小智设备 → 设备激活」完成绑定。");
  const ws = object(config.websocket);
  ensure(
    ws && typeof ws.url === "string" && /^wss:\/\/api\.tenclass\.net(?::443)?\/xiaozhi\/v1\/?$/.test(ws.url),
    "ORIGIN",
    "官方未返回受支持的加密语音地址。"
  );
  ensure(ws.version == null || ws.version === 1, "VERSION", "当前客户端支持小智 WebSocket v1。");
  ensure(
    typeof ws.token === "string" && /^(?:Bearer )?[\x21-\x7E]{1,2048}$/.test(ws.token),
    "TOKEN",
    "官方未返回有效的语音凭据，请检查设备绑定。"
  );
  return { url: ws.url, token: ws.token };
}
async function officialVoiceEndpoint(identity, signal, tools = false) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const stop = AbortSignal.any([signal, timeout]);
  try {
    stop.throwIfAborted();
    const device = requiredIdentity(identityHome, identity);
    const result = await post(
      device,
      stop,
      "config",
      async (response, status) => {
        const error = responseFailure(status);
        if (error) throw new QueryError(error);
        return officialVoiceConfig(await readJson(response, response.headers["content-type"]));
      },
      tools
    );
    stop.throwIfAborted();
    return result;
  } catch (e) {
    if (e instanceof DeviceError) throw e;
    throw new DeviceError("OTA", failures[reasonFor(e, signal, timeout)]);
  }
}
async function performQuery(signal, home, capture, expected) {
  const began = performance.now();
  const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
  let httpStatus = null;
  const clock = () => ({ checkedAt, elapsedMs: Math.round(performance.now() - began), httpStatus });
  const timeout = AbortSignal.timeout(timeoutMs);
  const stop = AbortSignal.any([signal, timeout]);
  try {
    stop.throwIfAborted();
    const identity = requiredIdentity(home, expected);
    const config = await post(identity, stop, "config", async (response, status) => {
      httpStatus = status;
      const failure2 = responseFailure(status);
      if (failure2) throw new QueryError(failure2);
      return readOfficialBody(
        response,
        response.headers["content-type"],
        capture ? (info2) => capture(info2, identity) : void 0
      );
    });
    stop.throwIfAborted();
    return { ...clock(), state: officialState(config), config };
  } catch (e) {
    return { ...clock(), state: "failed", reason: reasonFor(e, signal, timeout) };
  }
}
function lastOfficial(home = identityHome) {
  try {
    const lastFile = join4(home, "last-check.json");
    const stat = lstatSync2(lastFile);
    if (!stat.isFile() || stat.size > 2048) return null;
    return safeReport(JSON.parse(readFileSync3(lastFile, "utf8"))) ?? null;
  } catch {
    return null;
  }
}
async function report(signal, home, capture, expected) {
  const data = await performQuery(signal, home, capture, expected);
  const clean = safeReport(data);
  if (clean && !signal.aborted && !(clean.state === "failed" && clean.reason === "identity")) {
    const lastFile = join4(home, "last-check.json");
    const temp = lastFile + "." + randomUUID3() + ".tmp";
    let created = false;
    try {
      writeFileSync3(temp, JSON.stringify(clean), { flag: "wx", mode: 384 });
      created = true;
      renameSync(temp, lastFile);
    } catch {
      if (created)
        try {
          unlinkSync2(temp);
        } catch {
        }
    }
  }
  return data;
}
function queryOfficial(signal, home = identityHome) {
  return report(signal, home);
}
function createActivationSession(home = identityHome) {
  let session;
  return async (action, signal) => {
    const previous = session && session.until > Date.now() ? session : void 0;
    const check = action === CHECK_BINDING;
    let confirmed = false;
    if (check && previous?.hasChallenge) {
      const timeout = AbortSignal.timeout(2e4);
      const stop = AbortSignal.any([signal, timeout]);
      try {
        stop.throwIfAborted();
        const identity = requiredIdentity(home, previous.identity);
        const status = await post(identity, stop, "activate", async (_response, status2) => {
          if (status2 === 200 || status2 === 202) return status2;
          throw new QueryError(responseFailure(status2) ?? "refused");
        });
        stop.throwIfAborted();
        if (status === 202) return { state: "pending" };
        session = void 0;
        confirmed = true;
      } catch (error) {
        return { state: "failed", reason: reasonFor(error, signal, timeout) };
      }
    }
    let code;
    const result = await report(
      signal,
      home,
      (info2, identity) => {
        if (signal.aborted) return;
        code = info2.code;
        session = { identity, hasChallenge: info2.hasChallenge, until: Date.now() + displayMs };
      },
      check ? previous?.identity : void 0
    );
    if (signal.aborted) return { state: "failed", reason: "cancelled" };
    if (result.state === "failed")
      return confirmed ? { state: "refresh-needed" } : { state: "failed", reason: result.reason };
    if (result.state === "activation-required") return code ? { state: "code", code } : { state: "no-code" };
    session = void 0;
    if (confirmed) return { state: "bound" };
    return { state: result.state === "configured" ? "not-required" : "no-code" };
  };
}

// src/device/session.ts
function socketHeaders(identity, endpoint) {
  const result = {
    "Protocol-Version": "1",
    // Official firmware formats the same six bytes with lower-case hex on WSS.
    // Local emulators keep their previous, upper-case OTA representation.
    "Device-Id": endpoint.url.startsWith("wss:") ? identity.deviceId.toLowerCase() : identity.deviceId,
    "Client-Id": identity.clientId
  };
  if (endpoint.token)
    result.Authorization = endpoint.token.startsWith("Bearer ") ? endpoint.token : "Bearer " + endpoint.token;
  return result;
}
function greeting(enableTools = false) {
  return {
    type: "hello",
    version: 1,
    transport: "websocket",
    features: enableTools ? { mcp: true, mcp_20260728: true } : { mcp: false },
    audio_params: { format: "opus", sample_rate: 16e3, channels: 1, frame_duration: 60 }
  };
}
function acceptHello(payload) {
  const { type, transport, session_id, audio_params } = record(payload);
  const audio = record(audio_params);
  ensure(
    type === "hello" && transport === "websocket" && typeof session_id === "string" && /^[\w.-]{1,128}$/.test(session_id),
    "HELLO",
    "未取得有效会话"
  );
  ensure(
    audio.format === "opus" && (audio.channels ?? 1) === 1 && typeof audio.sample_rate === "number" && [16e3, 24e3, 48e3].includes(audio.sample_rate) && typeof audio.frame_duration === "number" && [10, 20, 40, 60].includes(audio.frame_duration),
    "FORMAT",
    "该连接使用的音频格式暂不支持"
  );
  return { id: session_id, format: { sampleRate: audio.sample_rate, frameMs: audio.frame_duration } };
}
var DeviceTurn = class {
  #id;
  #write;
  #push;
  #listening = false;
  #accept = false;
  #speaking = false;
  #wake = false;
  #lastWord = "";
  #valid = true;
  #mcp;
  constructor(id, write, push, mcp) {
    this.#mcp = mcp;
    this.#id = id;
    this.#write = write;
    this.#push = push;
  }
  #json(packet) {
    ensure(this.#valid, "CLOSED", "连接已断开");
    this.#write(JSON.stringify({ session_id: this.#id, ...packet }));
  }
  /** Text detection is a notification. It never opens a microphone or MCP turn. */
  detect(word) {
    ensure(validWakeWord(word), "WORD", "唤醒词格式无效");
    ensure(!this.#listening && !this.#accept, "ORDER", "请先结束上一轮");
    this.#mcp?.end();
    this.#lastWord = word;
    this.#wake = this.#accept = true;
    this.#json({ type: "listen", state: "detect", text: word });
  }
  start() {
    ensure(!this.#listening, "ORDER", "当前已经在听");
    if (this.#speaking || this.#accept) this.abort();
    this.#mcp?.listen();
    this.#json({ type: "listen", state: "start", mode: "manual" });
    this.#listening = this.#accept = true;
  }
  audio(bytes) {
    ensure(this.#valid && this.#listening, "ORDER", "请先开始说话");
    ensure(bytes.length > 0 && bytes.length <= 4096, "SIZE", "语音帧长度无效");
    this.#write(bytes);
  }
  finish() {
    ensure(this.#listening, "ORDER", "当前没有在听");
    this.#json({ type: "listen", state: "stop" });
    this.#mcp?.finish();
    this.#listening = false;
  }
  abort(reason) {
    this.#mcp?.end();
    this.#wake = this.#accept = this.#listening = this.#speaking = false;
    this.#json({ type: "abort", ...reason === "wake_word_detected" ? { reason } : {} });
    this.#push({ type: "speaking", active: false });
  }
  receive(value) {
    if (!this.#valid) return;
    if (value instanceof Uint8Array) {
      if (this.#accept && this.#speaking && value.length > 0 && value.length <= 4096)
        this.#push({ type: "audio", bytes: value });
      return;
    }
    const { type, state, text, session_id } = record(value);
    if (session_id != null && session_id !== this.#id) return;
    if (type === "mcp") {
      this.#mcp?.receive(record(value));
      return;
    }
    if (type === "goodbye") {
      this.dispose();
      this.#push({ type: "ended" });
      return;
    }
    if (!this.#accept) return;
    if (this.#listening && type === "tts") return;
    if (type === "stt" && (this.#wake || this.#lastWord && typeof text === "string" && text.replace(/[\s，。！？,.!?、]/gu, "") === this.#lastWord))
      return;
    if (type === "tts" && (state === "start" || state === "stop")) {
      this.#speaking = state === "start";
      if (!this.#speaking && !this.#listening) {
        this.#mcp?.end();
        this.#wake = this.#accept = false;
      }
      this.#push({ type: "speaking", active: this.#speaking });
    } else if (typeof text === "string" && text.length <= 512 && (type === "stt" || type === "tts" && state === "sentence_start")) {
      this.#push({ type: "caption", speaker: type === "stt" ? "child" : "device", text });
    }
  }
  dispose() {
    this.#mcp?.close();
    this.#lastWord = "";
    this.#wake = this.#accept = this.#listening = this.#speaking = this.#valid = false;
  }
};

// src/device/socket.ts
var cancelled = () => new DeviceError("CANCELLED", "连接已结束");
var lost = () => new DeviceError("SOCKET", "小智连接已断开");
var XiaozhiClient = class {
  #identity;
  #emit;
  #lifetime;
  #socket;
  #turn;
  #registry;
  #releaseDevice;
  #phase = { type: "state", phase: "offline", message: "未连接" };
  #retry;
  #tries = 0;
  constructor(identity, emit, registry = new McpRegistry()) {
    this.#registry = registry;
    this.#identity = identity;
    this.#emit = emit;
  }
  get status() {
    return { ...this.#phase };
  }
  get turn() {
    ensure(this.#turn, "OFFLINE", "小智尚未连接");
    return this.#turn;
  }
  #state(phase, message, format, failure2) {
    this.#phase = {
      type: "state",
      phase,
      message,
      ...format ? { format } : {},
      ...failure2 ? { failure: failure2 } : {}
    };
    this.#emit(this.status);
  }
  #release() {
    this.#turn?.dispose();
    this.#turn = void 0;
    this.#socket?.terminate();
    this.#socket = void 0;
    this.#releaseDevice?.();
    this.#releaseDevice = void 0;
  }
  disconnect() {
    clearTimeout(this.#retry);
    this.#lifetime?.abort();
    this.#lifetime = void 0;
    this.#release();
    if (this.#phase.phase !== "offline") this.#state("offline", "已断开");
  }
  async connect(target) {
    this.disconnect();
    this.#tries = 0;
    const lifetime = this.#lifetime = new AbortController();
    try {
      await this.#open(target === "official" ? target : { ...target }, lifetime.signal);
      return this.status;
    } catch (e) {
      if (lifetime.signal.aborted) throw cancelled();
      this.#release();
      const err = e instanceof DeviceError ? e : lost();
      this.#state("error", err.message);
      throw err;
    }
  }
  #reconnect(target, signal) {
    if (signal.aborted) return;
    this.#release();
    if (this.#tries >= 3) {
      this.#state("error", "连接中断，请检查本机服务后重试");
      return;
    }
    this.#state("retrying", "连接中断，正在重新握手");
    const delay2 = 500 * 2 ** this.#tries++;
    this.#retry = setTimeout(
      () => void this.#open(target, signal).catch(() => this.#reconnect(target, signal)),
      delay2
    );
  }
  async #open(target, signal) {
    if (signal.aborted) throw cancelled();
    this.#state("ota", target === "official" ? "正在获取小智官方配置" : "正在获取本机配置");
    if (target === "official") this.#releaseDevice = claimOfficialDevice();
    const address = target === "official" ? await officialVoiceEndpoint(this.#identity, signal, true) : await bootstrap(target, this.#identity, signal);
    if (signal.aborted) throw cancelled();
    this.#state("connecting", "正在连接小智");
    const ws = this.#socket = new WebSocket(address.url, {
      headers: socketHeaders(this.#identity, address),
      agent: false,
      followRedirects: false,
      handshakeTimeout: target === "official" ? 9e3 : 4500,
      rejectUnauthorized: true,
      perMessageDeflate: false,
      maxPayload: 32768
    });
    await new Promise((resolve2, reject2) => {
      let ready = false, done = false;
      const abort = () => fail(cancelled());
      const timer = setTimeout(
        () => fail(new DeviceError("TIMEOUT", "小智握手超时")),
        target === "official" ? 12e3 : 5500
      );
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
      };
      const fail = (err, transient = err.code === "SOCKET") => {
        if (done) return;
        done = true;
        cleanup();
        if (!ready) reject2(err);
        if (this.#socket !== ws) return;
        if (ready && !signal.aborted && target !== "official") this.#reconnect(target, signal);
        else {
          this.#release();
          if (ready && !signal.aborted)
            this.#state(
              "error",
              err.code === "FRAME" ? "小智返回了无法解析的语音消息。请重新开启。" : err.code === "REMOTE_CLOSE" ? err.message : "小智官方语音通道已关闭。请检查网络，并确认同一设备没有在其他窗口通话。",
              void 0,
              transient ? "socket" : void 0
            );
        }
      };
      const send = (frame) => {
        ensure(
          ws === this.#socket && !signal.aborted && ws.readyState === WebSocket.OPEN,
          "CLOSED",
          "连接已断开"
        );
        ensure(ws.bufferedAmount < 128 * 1024, "BUSY", "音频发送过慢");
        ws.send(frame, { binary: typeof frame !== "string" }, (e) => {
          if (e) fail(lost());
        });
      };
      signal.addEventListener("abort", abort, { once: true });
      ws.on("error", () => fail(lost()));
      ws.on("unexpected-response", (_req, response) => {
        response.destroy();
        fail(
          new DeviceError(
            "UPGRADE",
            response.statusCode === 401 || response.statusCode === 403 ? "小智未接受本次连接，请核对设备绑定。" : "小智语音握手失败，请稍后重试。"
          )
        );
      });
      ws.on(
        "close",
        (code) => fail(
          target === "official" && Number.isInteger(code) ? new DeviceError(
            "REMOTE_CLOSE",
            "小智官方语音连接已关闭（" + code + "）。请检查网络和同一设备的其他通话。"
          ) : lost(),
          [1e3, 1001, 1005, 1006, 1011, 1012, 1013, 1014].includes(code)
        )
      );
      ws.on("open", () => {
        if (signal.aborted || done) return;
        this.#state("hello", "正在协商语音格式");
        try {
          send(JSON.stringify(greeting(target === "official")));
        } catch {
          fail(lost());
        }
      });
      ws.on("message", (data, binary) => {
        if (signal.aborted || done || this.#socket !== ws) return;
        try {
          const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
          const value = binary ? buf : JSON.parse(buf.toString("utf8"));
          if (ready) {
            this.#turn?.receive(value);
            return;
          }
          const { id, format } = acceptHello(value);
          const tools = target === "official" ? new DeviceMcp(id, this.#registry, format, send, this.#emit) : void 0;
          this.#turn = new DeviceTurn(
            id,
            send,
            (event) => {
              this.#emit(event);
              if (event.type === "ended") this.disconnect();
            },
            tools
          );
          ready = true;
          cleanup();
          this.#state("ready", "小智已连接", format);
          resolve2();
        } catch (e) {
          fail(e instanceof DeviceError ? e : new DeviceError("FRAME", "小智消息格式不正确"));
        }
      });
    });
  }
};

// src/audio/native-models.ts
import { spawn } from "node:child_process";
import { existsSync, lstatSync as lstatSync3 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join5 } from "node:path";
import { fileURLToPath } from "node:url";
var modelsDir = () => join5(
  process.env.DSH_HOME || join5(homedir2(), ".dsh"),
  "speech-to-text",
  "sensevoice",
  "models",
  "sensevoice-onnx"
);
var senseFiles = [
  ["model.int8.onnx", 239233841, "c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51"],
  ["tokens.txt", 315894, "f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc"]
];
function nodeRuntime() {
  if (!process.versions.electron) return process.execPath;
  const resources = process.resourcesPath;
  const base = process.env.DSH_DESKTOP_PRIMARY_RUNTIME_DIR || resources && join5(resources, "runtime", "primary-runtime");
  return base && join5(base, "dependencies", "node", "bin", process.platform === "win32" ? "node.exe" : "node");
}
var entry = fileURLToPath(
  new URL(
    import.meta.url.endsWith(".ts") ? "./native-inference.ts" : "./native-inference.js",
    import.meta.url
  )
);
var NativeModels = class {
  #child;
  #next = 0;
  #pending = /* @__PURE__ */ new Map();
  #idle;
  #lifetime;
  constructor(lifetime) {
    this.#lifetime = lifetime;
    lifetime.addEventListener("abort", () => this.#close(), { once: true });
  }
  get hasSenseVoice() {
    try {
      const runtime2 = nodeRuntime();
      return !!runtime2 && existsSync(runtime2) && existsSync(entry) && senseFiles.every(([name2, size]) => {
        const file = lstatSync3(join5(modelsDir(), name2));
        return file.isFile() && file.size === size;
      });
    } catch {
      return false;
    }
  }
  #close(child = this.#child) {
    if (!child || child !== this.#child) return;
    this.#child = void 0;
    clearTimeout(this.#idle);
    for (const finish of this.#pending.values()) finish();
    if (child.connected) child.disconnect();
    if (child.exitCode === null && !child.killed) child.kill();
  }
  #start() {
    if (this.#child?.connected) return this.#child;
    this.#close();
    const node = nodeRuntime();
    if (!node || !existsSync(node) || !existsSync(entry)) return;
    const env = {};
    for (const key2 of [
      "SYSTEMROOT",
      "WINDIR",
      "TEMP",
      "TMP",
      "USERPROFILE",
      "HOME",
      "PATH",
      "DSH_HOME",
      "XIAOZHI_KOKORO_ROOT",
      "XIAOZHI_KOKORO_MODEL"
    ]) {
      const value = process.env[key2];
      if (value) env[key2] = value;
    }
    const child = spawn(node, [entry], {
      env,
      windowsHide: true,
      serialization: "json",
      stdio: ["ignore", "ignore", "ignore", "ipc"]
    });
    this.#child = child;
    child.on("error", () => this.#close(child));
    child.once("exit", () => this.#close(child));
    child.on("message", ({ id, result }) => {
      if (child === this.#child) this.#pending.get(id)?.(result);
    });
    return child;
  }
  async infer(input, signal) {
    if (this.#lifetime.aborted || signal.aborted || this.#pending.size >= 4) return;
    let child;
    try {
      child = this.#start();
    } catch {
      return;
    }
    if (!child) return;
    clearTimeout(this.#idle);
    const id = ++this.#next;
    return new Promise((resolve2) => {
      const timer = setTimeout(() => this.#close(child), input.op === "tts" ? 82e3 : 15e3);
      const abort = () => finish();
      const finish = (result) => {
        if (!this.#pending.delete(id)) return;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        if (!this.#pending.size && this.#child === child)
          this.#idle = setTimeout(() => this.#close(child), 9e4).unref();
        resolve2(result);
      };
      this.#pending.set(id, finish);
      signal.addEventListener("abort", abort, { once: true });
      try {
        child.send({ id, input }, (err) => {
          if (err) finish();
        });
      } catch {
        finish();
      }
    });
  }
};

// src/speech.ts
import { spawn as spawn2 } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { join as join6 } from "node:path";
var localGrammar = [
  "停止",
  "停",
  "退出语音",
  "关闭语音",
  "结束语音",
  "停一下",
  "暂停朗读",
  "停止朗读",
  "暂停一下",
  "打断",
  "先别说了"
];
var unavailable = { speech: false, english: false, recognition: false };
var base64 = (text) => Buffer.from(text, "utf8").toString("base64");
function wave(pcm, sampleRate = 16e3) {
  const fmt = Buffer.alloc(44);
  fmt.write("RIFF", 0);
  fmt.writeUInt32LE(pcm.length + 36, 4);
  fmt.write("WAVEfmt ", 8);
  fmt.writeUInt32LE(16, 16);
  fmt.writeUInt16LE(1, 20);
  fmt.writeUInt16LE(1, 22);
  fmt.writeUInt32LE(sampleRate, 24);
  fmt.writeUInt32LE(sampleRate * 2, 28);
  fmt.writeUInt16LE(2, 32);
  fmt.writeUInt16LE(16, 34);
  fmt.write("data", 36);
  fmt.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([fmt, pcm]);
}
var LocalSpeech = class {
  #proc;
  #queue = [];
  #ready;
  #closed = false;
  get closed() {
    return this.#closed;
  }
  async #request(message, timeout = 7500) {
    const proc = this.#proc;
    if (!proc || this.#closed || this.#queue.length >= 4) return "";
    return await new Promise((resolve2) => {
      const timer = setTimeout(() => this.close(), timeout);
      this.#queue.push({ resolve: resolve2, timer });
      proc.stdin.write(JSON.stringify(message) + "\n");
    });
  }
  ready() {
    if (this.#closed || process.platform !== "win32") return Promise.resolve(unavailable);
    if (this.#ready) return this.#ready;
    const file = fileURLToPath2(new URL("./windows-speech.ps1", import.meta.url));
    const system2 = process.env.SystemRoot || "C:/Windows";
    const bin = join6(system2, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const proc = this.#proc = spawn2(bin, ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", file], {
      windowsHide: true,
      stdio: "pipe"
    });
    proc.stderr.resume();
    proc.on("error", () => this.close());
    proc.stdin.on("error", () => this.close());
    proc.once("exit", () => this.close());
    createInterface({ input: proc.stdout, crlfDelay: Infinity }).on("line", (line) => {
      const job = this.#queue.shift();
      if (job) {
        clearTimeout(job.timer);
        job.resolve(line);
      }
    });
    this.#ready = this.#request(
      {
        op: "init",
        data: base64(JSON.stringify(localGrammar)),
        controls: base64(JSON.stringify(localGrammar))
      },
      18e3
    ).then((line) => {
      const [type, cn, en, rec] = line.split(" ");
      if (type !== "init") return unavailable;
      return { speech: cn === "True", english: en === "True", recognition: rec === "True" };
    });
    return this.#ready;
  }
  async synthesize(text, language = "zh-CN", slow = false) {
    if (!text || typeof text !== "string" || text.length > 160 || !["zh-CN", "en-US"].includes(language))
      return;
    const available = await this.ready();
    if (language === "zh-CN" ? !available.speech : !available.english) return;
    const line = await this.#request({ op: "speak", data: base64(text), lang: language, slow: !!slow });
    if (!line.startsWith("pcm ")) return;
    const pcm = Buffer.from(line.slice(4), "base64");
    if (pcm.length > 320 && pcm.length <= 12e5) return pcm;
    return void 0;
  }
  async recognize(pcm) {
    if (pcm.length < 3200 || pcm.length % 2 !== 0 || pcm.length > 16e4 || !(await this.ready()).recognition)
      return;
    const line = await this.#request({ op: "recognize", data: pcm.toString("base64") });
    const [type, score, data] = line.split(" ");
    if (type !== "heard" || !data) return;
    const text = Buffer.from(data, "base64").toString("utf8");
    if (localGrammar.some((item) => item === text)) return { text, confidence: Number(score) / 100 };
    return void 0;
  }
  async wake(pcm, word) {
    if (!validWakeWord(word) || pcm.length < 3200 || pcm.length % 2 || pcm.length > 16e4 || !(await this.ready()).recognition)
      return;
    const line = await this.#request({ op: "wake", word: base64(word), data: pcm.toString("base64") });
    if (line === "none") return 0;
    const [type, score, data] = line.split(" ");
    if (type !== "heard" || !data || !/^(?:[0-9]{1,2}|100)$/.test(score)) return;
    return Buffer.from(data, "base64").toString("utf8") === word ? Number(score) / 100 : 0;
  }
  async dictate(pcm) {
    if (pcm.length < 3200 || pcm.length % 2 || pcm.length > 48e4 || !(await this.ready()).recognition)
      return;
    const result = await this.#request({ op: "dictate", data: pcm.toString("base64") }, 17e3);
    if (result === "none") return "";
    const [type, , data] = result.split(" ");
    if (type !== "heard" || !data) return;
    const text = Buffer.from(data, "base64").toString("utf8").trim();
    return text.length <= 480 && !/[\p{Cc}\p{Cf}]/u.test(text) ? text : "";
  }
  close() {
    this.#closed = true;
    for (const job of this.#queue.splice(0)) {
      clearTimeout(job.timer);
      job.resolve("");
    }
    this.#proc?.stdin.end();
    this.#proc?.kill();
    this.#proc = void 0;
  }
};

// src/audio/kokoro-host.ts
import { createHash } from "node:crypto";
import { createReadStream, existsSync as existsSync2, readFileSync as readFileSync4, statSync } from "node:fs";
import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir as homedir3 } from "node:os";
import { join as join7, resolve } from "node:path";
import { spawn as spawn3 } from "node:child_process";
import Bzip2 from "@foxglove/wasm-bz2";
var kokoroArchive = {
  url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_1.tar.bz2",
  size: 364828737,
  hash: "6875844c082121da6e448dcb1e7f22f579042589e48611907a7d4913e88bed62",
  expanded: 426915840
};
var folder = "kokoro-multi-lang-v1_1";
var marker = ".kokoro-fp32.json";
var required = [
  ["model.onnx", 325561476, "99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f"],
  ["voices.bin", 53790720, "e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c"],
  ["tokens.txt", 1111, "931ab2df2400cd65d580a22402024c2347ced8ae9ea300e545144b1aacc48e14"],
  ["lexicon-us-en.txt", 5956885, "7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14"],
  ["lexicon-zh.txt", 2122145, "b8a5355d282c26b2e6b739c79dcf9a899f92abd7af3361f4039684b384da9486"],
  ["phone-zh.fst", 88630, "1ac2b6fa56b1442320c4de7db08353bab8963a2b57f365eebcdd3a2d3562f8d7"],
  ["date-zh.fst", 59154, "eb8aa079ae3cb81d8f4404992f39d61a0cb990947512b5b8d1e54d1f6980e718"],
  ["number-zh.fst", 64482, "743f402181fcfebf76cc2f0546b71fa26476e626fbe4e460fb7b4c3a7a8bd5bd"]
];
var progress = { phase: "idle", loaded: 0 };
var installing;
var runtime;
var loading;
var queue = Promise.resolve();
function dataRoot() {
  return resolve(
    process.env.XIAOZHI_KOKORO_ROOT || join7(process.env.DSH_HOME || join7(homedir3(), ".dsh"), "xiaozhi-tts")
  );
}
function modelDir() {
  const override = process.env.XIAOZHI_KOKORO_MODEL;
  return override ? resolve(override) : join7(dataRoot(), folder);
}
function filesPresent(dir) {
  try {
    if (!existsSync2(join7(dir, "espeak-ng-data")) || !existsSync2(join7(dir, "dict"))) return false;
    for (const [name2, size] of required) {
      const path = join7(dir, name2);
      if (!existsSync2(path) || statSync(path).size !== size) return false;
    }
    return true;
  } catch {
    return false;
  }
}
function installed() {
  const dir = modelDir();
  if (process.env.XIAOZHI_KOKORO_MODEL) return filesPresent(dir);
  try {
    if (!existsSync2(join7(dataRoot(), marker))) return false;
    const record2 = JSON.parse(
      // The marker is written only after archive and every required file hash pass.
      // It is not a trust boundary: the model files still have to exist.
      readFileSync4(join7(dataRoot(), marker), "utf8")
    );
    return record2.archive === kokoroArchive.hash && filesPresent(dir);
  } catch {
    return false;
  }
}
function kokoroStatus() {
  const ready = installed();
  return {
    installed: ready,
    installing: !!installing,
    phase: ready ? "done" : progress.phase === "done" ? "idle" : progress.phase,
    loaded: ready ? kokoroArchive.size : progress.loaded,
    size: kokoroArchive.size,
    ...progress.error && !ready ? { error: progress.error } : {}
  };
}
function hashFile(path) {
  return new Promise((resolveHash, reject2) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolveHash(hash.digest("hex")));
    stream.on("error", reject2);
  });
}
async function extract(archive, target, bzip2) {
  await new Promise((resolveExtract, reject2) => {
    const child = spawn3("tar", [bzip2 ? "-xjf" : "-xf", archive, "-C", target], {
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"]
    });
    let detail = "";
    child.stderr?.on("data", (chunk) => {
      if (detail.length < 400) detail += String(chunk);
    });
    child.on("error", (error) => reject2(error));
    child.on("close", (code) => {
      if (code === 0) resolveExtract();
      else reject2(Error(detail.trim() || "tar exit " + code));
    });
  });
}
async function installKokoro() {
  const root = dataRoot();
  const target = join7(root, folder);
  const temp = join7(root, ".extract");
  const partial = join7(root, folder + ".tar.bz2.partial");
  const archive = join7(root, folder + ".tar.bz2");
  const tar = join7(root, folder + ".tar");
  const controller = new AbortController();
  let stalled = false;
  let stall;
  const arm = () => {
    clearTimeout(stall);
    stall = setTimeout(() => {
      stalled = true;
      controller.abort();
    }, 3e4);
  };
  try {
    await mkdir(root, { recursive: true });
    await rm(temp, { recursive: true, force: true });
    progress = { phase: "downloading", loaded: 0 };
    arm();
    const response = await fetch(kokoroArchive.url, { redirect: "follow", signal: controller.signal });
    if (!response.ok || !response.body) throw Error("网络下载失败");
    const length = Number(response.headers.get("content-length"));
    if (Number.isFinite(length) && length !== kokoroArchive.size) throw Error("模型包大小不符");
    const file = await open(partial, "w");
    try {
      const reader = response.body.getReader();
      while (true) {
        arm();
        const { done, value } = await reader.read();
        if (done) break;
        await file.write(value);
        progress = { phase: "downloading", loaded: progress.loaded + value.byteLength };
        if (progress.loaded > kokoroArchive.size) throw Error("模型包过大");
      }
    } finally {
      await file.close();
    }
    progress = { phase: "verifying", loaded: kokoroArchive.size };
    if (statSync(partial).size !== kokoroArchive.size) throw Error("模型包大小不符");
    if (await hashFile(partial) !== kokoroArchive.hash) throw Error("模型包 SHA-256 校验失败");
    await rename(partial, archive);
    progress = { phase: "extracting", loaded: kokoroArchive.size };
    await mkdir(temp, { recursive: true });
    await extract(archive, temp, true).catch(async () => {
      await rm(temp, { recursive: true, force: true });
      await mkdir(temp, { recursive: true });
      const compressed = new Uint8Array(await readFile(archive));
      const bzip = await Bzip2.init();
      const expanded = bzip.decompress(compressed, kokoroArchive.expanded);
      await writeFile(tar, expanded);
      await rm(archive, { force: true });
      await extract(tar, temp, false);
      await rm(tar, { force: true });
    });
    const source = join7(temp, folder);
    if (!filesPresent(source)) throw Error("模型文件不完整");
    for (const [name2, , expected] of required) {
      if (await hashFile(join7(source, name2)) !== expected) throw Error("模型文件校验失败");
    }
    progress = { phase: "verifying", loaded: kokoroArchive.size };
    await rm(target, { recursive: true, force: true });
    await rename(source, target);
    await writeFile(join7(root, marker), JSON.stringify({ archive: kokoroArchive.hash, version: 1 }));
    await rm(temp, { recursive: true, force: true });
    await rm(archive, { force: true });
    await rm(tar, { force: true });
    progress = { phase: "done", loaded: kokoroArchive.size };
  } catch (error) {
    const detail = stalled ? "下载超时，请检查网络后重试。" : error instanceof Error ? error.message.replace(/\s+/g, " ").trim().slice(0, 120) : "";
    const checksumOrExtract = error instanceof Error && /SHA-256|校验|不完整|大小|过大|tar /.test(error.message);
    progress = {
      phase: "error",
      loaded: 0,
      error: (checksumOrExtract ? "Kokoro 模型文件校验或解包失败：" : "") + (detail || "下载 Kokoro 模型失败，请检查网络、磁盘空间或系统 tar 后重试。")
    };
    try {
      await rm(partial, { force: true });
      await rm(archive, { force: true });
      await rm(tar, { force: true });
      await rm(temp, { recursive: true, force: true });
    } catch {
    }
  } finally {
    clearTimeout(stall);
  }
}
function startKokoroInstall() {
  if (installed() || installing) return kokoroStatus();
  installing = installKokoro().finally(() => {
    installing = void 0;
  });
  return kokoroStatus();
}
function serial(job) {
  const result = queue.then(job, job);
  queue = result.then(
    () => void 0,
    () => void 0
  );
  return result;
}
async function loadKokoro() {
  const dir = modelDir();
  if (!installed()) throw Error("Kokoro 模型未下载");
  if (runtime?.dir === dir) return runtime;
  if (!loading) {
    const task = (async () => {
      const require2 = createRequire(import.meta.url);
      const native = require2("sherpa-onnx-node");
      const config = {
        model: {
          kokoro: {
            model: join7(dir, "model.onnx"),
            voices: join7(dir, "voices.bin"),
            tokens: join7(dir, "tokens.txt"),
            dataDir: join7(dir, "espeak-ng-data"),
            dictDir: join7(dir, "dict"),
            lexicon: join7(dir, "lexicon-us-en.txt") + "," + join7(dir, "lexicon-zh.txt"),
            lang: "multi",
            lengthScale: 1
          },
          debug: false,
          numThreads: 4,
          provider: "cpu"
        },
        ruleFsts: join7(dir, "phone-zh.fst") + "," + join7(dir, "date-zh.fst") + "," + join7(dir, "number-zh.fst"),
        ruleFars: "",
        maxNumSentences: 1
      };
      const engine = await native.OfflineTts.createAsync(config);
      const loaded = { dir, engine, native };
      runtime = loaded;
      return loaded;
    })();
    loading = task;
    task.catch(() => {
      if (loading === task) loading = void 0;
    });
  }
  if (!loading) throw Error("Kokoro 模型加载失败");
  return await loading;
}
function pcm16(samples) {
  const pcm = Buffer.allocUnsafe(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const value = Number.isFinite(samples[i]) ? Math.max(-1, Math.min(1, samples[i])) : 0;
    pcm.writeInt16LE(Math.round(value * 32767), i * 2);
  }
  return pcm;
}
async function kokoroSpeak(text, language, slow, signal) {
  if (!installed())
    return {
      ok: false,
      message: "Kokoro 本机朗读模型尚未下载，请到语音设置下载模型，或切回 Windows 系统语音。"
    };
  if (signal.aborted) return void 0;
  try {
    return await serial(async () => {
      signal.throwIfAborted();
      const { engine, native } = await loadKokoro();
      if (signal.aborted) return void 0;
      const audio = await engine.generateAsync({
        text,
        generationConfig: new native.GenerationConfig({
          sid: language === "en-US" ? 0 : 48,
          speed: slow ? 0.8 : 1,
          silenceScale: 0.2
        })
      });
      if (signal.aborted) return void 0;
      const pcm = pcm16(audio.samples);
      try {
        return { ok: true, data: wave(pcm, audio.sampleRate).toString("base64") };
      } finally {
        pcm.fill(0);
      }
    });
  } catch {
    if (signal.aborted) return void 0;
    return { ok: false, message: "Kokoro 本机朗读加载或合成失败，请检查模型文件或稍后重试。" };
  }
}

// src/voice-host.ts
var noCache = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
var reject = (status) => new Response(null, { status, headers: noCache });
function voiceHandler(tag, maxBytes2, run, lifetime) {
  return async (request2) => {
    const { headers, signal } = request2;
    const site = headers.get("sec-fetch-site");
    if (request2.method !== "POST" || headers.get("x-xiaozhi-voice") !== tag || site !== null && site !== "same-origin" || new URL(request2.url).search || signal.aborted)
      return reject(403);
    if (headers.get("content-type") !== "application/json") return reject(415);
    if (Number(headers.get("content-length")) > maxBytes2) return reject(413);
    let msg;
    try {
      const bytes = await request2.arrayBuffer();
      if (bytes.byteLength > maxBytes2) return reject(413);
      msg = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return reject(400);
    }
    if (!isRecord(msg) || typeof msg.op !== "string" || signal.aborted) return reject(400);
    if (msg.op === "probe") {
      if (Object.keys(msg).length !== 1 || lifetime?.aborted) return reject(400);
      return Response.json(
        { ok: true, channel: tag, revision: voiceRevision, version: clientVersion },
        { headers: noCache }
      );
    }
    try {
      const result = await run(msg, signal);
      if (signal.aborted) return reject(408);
      return result === void 0 ? reject(400) : Response.json(result, { headers: noCache });
    } catch {
      return reject(503);
    }
  };
}
var localSpeechProvider = "sensevoice-local";
var localSpeechLanguage = "zh";
function providerRecordable(phase) {
  return phase === "ready" || phase === "standby" || phase === "waking";
}
function alignedSpeech(pcm) {
  const unit = 32;
  let start = 0, end = pcm.length;
  while (start < end && Math.abs(pcm.readInt16LE(start)) < 50) start += 2;
  if (start === end) return pcm;
  while (end > start && Math.abs(pcm.readInt16LE(end - 2)) < 50) end -= 2;
  const from = Math.max(0, start - 160 * unit);
  const to = Math.min(pcm.length, end + 200 * unit);
  const size = end - start + 360 * unit;
  if (size > 48e4) return pcm;
  const output = Buffer.alloc(size);
  pcm.copy(output, 160 * unit - (start - from), from, to);
  return output;
}
function createSpeechHandler(lifetime, create = () => new LocalSpeech(), dsh, tts, native) {
  let engine;
  let idle;
  let busy2 = 0;
  function close() {
    clearTimeout(idle);
    engine?.close();
    engine = void 0;
  }
  lifetime.addEventListener("abort", close, { once: true });
  const run = async (input, signal) => {
    const { op, data, text, language, slow } = input;
    const requestedEngine = input.engine;
    const keys2 = Object.keys(input);
    if (op === "info") {
      if (keys2.length !== 1) return;
    } else if (op === "companion-info" || op === "transcribe") {
      if (!validAsr(input.asr) || (op === "companion-info" ? keys2.length !== 2 : keys2.length !== (input.commandsOnly === true ? 4 : 3) || !plainAudio(data, 64e4)))
        return;
    } else if (op === "tts-info") {
      if (keys2.length !== 1) return;
    } else if (op === "kokoro-info" || op === "kokoro-download") {
      if (keys2.length !== 1) return;
    } else if (op === "speak-dsh") {
      if (keys2.length !== 2 || typeof text !== "string" || !text.trim() || text.length > 1e3) return;
    } else if (op === "wake") {
      if (keys2.length !== 3 || !validWakeWord(input.word) || !plainAudio(data, 213336)) return;
    } else if (op === "recognize" || op === "command" || op === "dictate") {
      if (keys2.length !== 2 || !plainAudio(data, op === "dictate" ? 64e4 : 213336)) return;
    } else if (op === "speak") {
      if (keys2.some((k) => !["op", "text", "language", "slow", "engine"].includes(k)) || requestedEngine !== void 0 && requestedEngine !== "kokoro" || typeof text !== "string" || !text.trim() || text.length > 160 || language !== "zh-CN" && language !== "en-US" || slow !== void 0 && typeof slow !== "boolean")
        return;
    } else return;
    if (lifetime.aborted || signal.aborted || busy2 >= 4) return { ok: false };
    let pcm;
    const fullLength = op === "dictate" || op === "transcribe";
    if (op === "recognize" || op === "command" || fullLength || op === "wake") {
      pcm = Buffer.from(data, "base64");
      if (pcm.length < 3200 || pcm.length > (fullLength ? 48e4 : 16e4) || pcm.length % 2) {
        pcm.fill(0);
        return;
      }
    }
    busy2++;
    clearTimeout(idle);
    try {
      if (op === "kokoro-info") return { ok: true, kokoro: kokoroStatus() };
      if (op === "kokoro-download") return { ok: true, kokoro: startKokoroInstall() };
      if (op === "tts-info") return { ok: true, dshSpeak: dshTtsReady() };
      if (op === "speak-dsh") {
        const spoken = await dshSpeak(text, signal);
        if (spoken) return spoken;
        return { ok: false, message: "DSH 云端朗读尚未就绪，请启用 DSH 朗读并登录 DeepSeek。" };
      }
      if (op === "speak" && requestedEngine === "kokoro") {
        if (native && kokoroStatus().installed) {
          const voice = await native.infer(
            {
              op: "tts",
              text,
              language,
              slow: slow === true
            },
            signal
          );
          return voice ?? { ok: false, message: "Kokoro 本机朗读暂时不可用，请检查本机模型和运行环境。" };
        }
        const result2 = await kokoroSpeak(
          text,
          language,
          slow === true,
          signal
        );
        return result2 ?? { ok: false };
      }
      if ((op === "companion-info" || op === "transcribe") && input.asr !== "windows") {
        if (op === "companion-info" && commandReady()) return { ok: true, asr: "sensevoice" };
        if (op === "transcribe" && pcm && commandReady()) {
          const line = await dshCommand(pcm, signal, 480);
          if (signal.aborted || lifetime.aborted) return { ok: false };
          if (line !== void 0) return { ok: true, text: line, asr: "sensevoice" };
        }
        if (native?.hasSenseVoice && !signal.aborted && !lifetime.aborted) {
          if (op === "companion-info") {
            const ready = await native.infer({ op: "prepare-asr" }, signal);
            if (signal.aborted || lifetime.aborted) return { ok: false };
            if (ready?.ok) return { ok: true, asr: "sensevoice" };
          }
          if (pcm) {
            const answer = await native.infer({ op: "asr", data }, signal);
            if (signal.aborted || lifetime.aborted) return { ok: false };
            if (answer?.ok) return answer;
          }
        }
        if (input.asr === "sensevoice") return { ok: false };
      }
      if (!engine || engine.closed) engine = create();
      const worker = engine;
      const available = await worker.ready();
      if (signal.aborted || lifetime.aborted || worker.closed) return { ok: false };
      if (op === "companion-info")
        return available.recognition && worker.dictate ? { ok: true, asr: "windows" } : { ok: false };
      if (op === "info")
        return {
          ok: true,
          ...available,
          ...commandReady() ? { commands: true } : {}
        };
      if (op === "speak") {
        const sample = await worker.synthesize(text, language, slow === true);
        if (!sample || lifetime.aborted || signal.aborted) return { ok: false };
        try {
          return { ok: true, data: wave(sample).toString("base64") };
        } finally {
          sample.fill(0);
        }
      }
      if (op === "command" && pcm) {
        const text2 = await dshCommand(pcm, signal);
        if (text2 !== void 0) {
          pcm.fill(0);
          return { ok: true, text: text2 };
        }
      }
      if (!pcm || !available.recognition) return { ok: false };
      if (op === "wake") {
        const confidence = await worker.wake?.(pcm, input.word);
        if (typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1 || worker.closed || signal.aborted || lifetime.aborted)
          return { ok: false };
        return { ok: true, confidence };
      }
      if (fullLength) {
        if (op === "transcribe") {
          const aligned = alignedSpeech(pcm);
          if (aligned !== pcm) pcm.fill(0);
          pcm = aligned;
        }
        const text2 = await worker.dictate?.(pcm);
        if (typeof text2 !== "string" || text2.length > 480 || worker.closed || signal.aborted || lifetime.aborted)
          return { ok: false };
        if (op === "transcribe") return { ok: true, asr: "windows", text: text2.trim() };
        return { ok: true, text: text2 };
      }
      const result = await worker.recognize(pcm);
      if (worker.closed || lifetime.aborted || signal.aborted) return { ok: false };
      return {
        ok: true,
        text: result && Number.isFinite(result.confidence) && result.confidence >= 0.68 ? result.text : ""
      };
    } finally {
      pcm?.fill(0);
      busy2--;
      if (!busy2 && !lifetime.aborted) idle = setTimeout(close, 9e4).unref();
    }
  };
  function commandReady() {
    try {
      const service = dsh?.();
      if (!service) return false;
      const provider = service.snapshot().providers.find((p) => p.id === localSpeechProvider);
      return !!provider && providerRecordable(provider.preparation?.phase);
    } catch {
      return false;
    }
  }
  function dshTtsReady() {
    try {
      const service = tts?.();
      if (!service) return false;
      const snapshot = service.snapshot();
      const provider = snapshot.providers.find((item) => item.id === snapshot.selected);
      return provider?.availability?.phase === "ready";
    } catch {
      return false;
    }
  }
  async function dshSpeak(text, signal) {
    try {
      const service = tts?.();
      if (!service || !dshTtsReady()) return void 0;
      const snapshot = service.snapshot();
      const provider = snapshot.providers.find((item) => item.id === snapshot.selected);
      if (!provider || text.length > provider.maxCharacters) return void 0;
      const spec = service.resolve({ text });
      const scope = AbortSignal.any([signal, AbortSignal.timeout(9e4)]);
      const parts = [];
      let total = 0;
      for await (const chunk of service.synthesize(spec, scope)) {
        if (!(chunk instanceof Uint8Array) || !chunk.length) return void 0;
        total += chunk.byteLength;
        if (total > 6e6) return void 0;
        parts.push(Buffer.from(chunk));
      }
      if (!total || total % 2 || lifetime.aborted || signal.aborted) return void 0;
      const pcm = Buffer.concat(parts, total);
      try {
        return { ok: true, data: wave(pcm, provider.audio.sampleRate).toString("base64") };
      } finally {
        pcm.fill(0);
      }
    } catch {
      return void 0;
    }
  }
  async function dshCommand(pcm, signal, limit = 80) {
    if (!commandReady()) return void 0;
    try {
      const service = dsh?.();
      if (!service) return void 0;
      const audio = new Uint8Array(wave(pcm));
      try {
        const spec = service.resolve({
          audio,
          providerId: localSpeechProvider,
          language: localSpeechLanguage
        });
        const transcript = await service.transcribe(
          spec,
          AbortSignal.any([signal, lifetime, AbortSignal.timeout(9e3)])
        );
        if (typeof transcript?.text !== "string" || signal.aborted || lifetime.aborted) return;
        const text = transcript.text.trim();
        if (limit === 80) return text.slice(0, 80) || void 0;
        return text.length <= limit && !/[\p{Cc}\p{Cf}]/u.test(text) ? text : "";
      } finally {
        audio.fill(0, 44);
      }
    } catch {
      return void 0;
    }
  }
  return voiceHandler(SPEECH_TAG, maxSpeechBody, run, lifetime);
}

// src/companion/model.ts
function identifier(s) {
  return typeof s === "string" && s.length > 0 && s.length <= 180 && s === s.trim() && !/[\p{Cc}\p{Cf}<>\\]|:\/\//u.test(s);
}
function validRoute(value) {
  return isRecord(value) && Object.keys(value).length === 2 && identifier(value.provider) && identifier(value.model);
}
function sameModel(a, b) {
  return a.provider === b?.provider && a.model === b.model;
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

// src/companion/contract.ts
var companionPath = OTA_CHANNEL + "/companion";
var companionTag = "xiaozhi-companion-v1";
var turnLimit2 = 4;
var responseLimit = 360;
var inputLimit = 480;
var deadline = 35e3;
function plain(value, limit) {
  return typeof value === "string" && value.length > 0 && value.length <= limit && value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value);
}
function privateLine(value) {
  const normalized = value.normalize("NFKC").replace(/[\s，。！？,.!?]/gu, "");
  if (/不想活|想死|想自杀|伤害自己|割腕|想跳楼|想消失|我住在|我家在|我的学校|我在.+上学/u.test(normalized))
    return true;
  return sensitive(value.replace(/(?:你|小智)(?:的名字|叫什么名字)|我叫小智/gu, ""));
}
function safePair(pair) {
  return isRecord(pair) && Object.keys(pair).length === 2 && plain(pair.question, inputLimit) && plain(pair.answer, responseLimit) && !privateLine(pair.question) && !privateLine(pair.answer);
}
function validTurn(p) {
  return p.op === "turn" && Object.keys(p).every((k) => ["op", "model", "text", "history", "previous"].includes(k)) && (p.model === "default" || validRoute(p.model)) && (p.previous === void 0 || validRoute(p.previous)) && plain(p.text, inputLimit) && !privateLine(p.text) && Array.isArray(p.history) && p.history.length <= turnLimit2 && p.history.every(safePair);
}
function usableReply(reply2) {
  return isRecord(reply2) && validRoute(reply2.route) && Array.isArray(reply2.calls) && reply2.calls.length === 0 && plain(reply2.text, responseLimit) && !privateLine(reply2.text);
}

// src/companion/host.ts
var system = "你是小智，用简短自然的中文回答。history 是最近的问答，text 是本轮用户的话。不要声称操作过设备，不要索取或复述隐私信息。";
function current(ctx) {
  const value = ctx.current?.();
  if (!isRecord(value)) return;
  const route = { provider: value.provider, model: value.model };
  return validRoute(route) ? route : void 0;
}
async function groups(ctx) {
  const providers = ctx.llm.listProviders().filter((p) => identifier(p.id));
  const rows = await Promise.all(
    providers.map(async (p) => {
      try {
        const list = await ctx.llm.listModels(p.id);
        return list.filter((m) => identifier(m.id)).map((m) => ({ provider: p.id, model: m.id }));
      } catch {
        return [];
      }
    })
  );
  return rows.flat();
}
async function complete(ctx, turn, signal) {
  const chosen = turn.model === "default" ? current(ctx) : turn.model;
  if (!chosen) return;
  const { provider, model } = chosen;
  if (turn.model !== "default") {
    if (!ctx.llm.listProviders().some((p) => p.id === provider)) return;
    if (!(await ctx.llm.listModels(provider)).some((m) => m.id === model)) return;
  }
  signal.throwIfAborted();
  const info2 = await ctx.llm.resolveModelInfo(provider, model, signal);
  const effort = ["off", "none", "minimal", "low"].find(
    (id) => info2.reasoning?.efforts?.some((e) => e.id === id)
  );
  const history = sameModel(chosen, turn.previous) ? turn.history : [];
  const input = {
    history,
    text: turn.text
  };
  const options = {
    provider,
    model,
    purpose: "xiaozhi-companion",
    system,
    tools: [],
    messages: [{ role: "user", content: [{ type: "text", text: JSON.stringify(input) }] }],
    ...effort ? { reasoningEffort: effort } : {},
    maxTokens: 640,
    signal
  };
  signal.throwIfAborted();
  if (turn.model === "default" && !sameModel(chosen, current(ctx))) return;
  let deltas = "", final = "", finished = false;
  for await (const chunk of ctx.llm.stream(options)) {
    signal.throwIfAborted();
    if (!isRecord(chunk) || finished || chunk.type === "error") return;
    if (chunk.type === "text-delta" && typeof chunk.text === "string") deltas += chunk.text;
    else if (chunk.type === "block-end" && isRecord(chunk.block)) {
      const block = chunk.block;
      if (block.type === "text" && typeof block.text === "string") final += block.text;
      if (block.type === "tool-call") return;
    } else if (chunk.type === "finish") {
      if (!isRecord(chunk.reason) || chunk.reason.kind !== "stop") return;
      finished = true;
    }
    if (final.length > responseLimit || deltas.length > responseLimit) return;
  }
  signal.throwIfAborted();
  if (!finished || deltas && final && deltas !== final || turn.model === "default" && !sameModel(chosen, current(ctx)))
    return;
  const text = (final || deltas).replace(/\s+/gu, " ").trim();
  const answer = { route: chosen, text, calls: [] };
  return usableReply(answer) ? answer : void 0;
}
function companionHandler(services, lifetime) {
  let busy2 = 0;
  return voiceHandler(
    companionTag,
    18e3,
    async (msg, signal) => {
      const listing = msg.op === "models" && Object.keys(msg).length === 1;
      if (!listing && !validTurn(msg)) return;
      const ctx = services();
      if (!ctx || busy2 >= 4 || lifetime.aborted) return { ok: false, error: "unavailable" };
      const scope = AbortSignal.any([lifetime, signal, AbortSignal.timeout(listing ? 9e3 : deadline)]);
      busy2++;
      try {
        if (listing) return { ok: true, selected: current(ctx), models: await groups(ctx) };
        if (!validTurn(msg)) return;
        if (msg.model === "default" && !current(ctx)) return { ok: false, error: "missing" };
        const answer = await complete(ctx, msg, scope);
        return answer && !scope.aborted ? { ok: true, ...answer } : { ok: false, error: "invalid" };
      } catch {
        return { ok: false, error: scope.aborted ? "timeout" : "unavailable" };
      } finally {
        busy2--;
      }
    },
    lifetime
  );
}

// src/window-host.ts
import { spawn as spawn4 } from "node:child_process";
import { join as join8 } from "node:path";
import { fileURLToPath as fileURLToPath3 } from "node:url";
import { createInterface as createInterface2 } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

// src/window-contract.ts
var WINDOW_PATH = OTA_CHANNEL + "/call-window";
var WINDOW_TAG = "xiaozhi-window-v1";
var values = ["shown", "front", "hidden", "minimized", "locked", "unknown"];
function windowState(value) {
  return values.some((s) => s === value);
}

// src/window-host.ts
function windows() {
  if (process.platform !== "win32" || !process.versions.electron || process.env.ELECTRON_RUN_AS_NODE !== "1")
    return;
  const bin = join8(
    process.env.SystemRoot || "C:/Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe"
  );
  const file = fileURLToPath3(new URL("./windows-call-state.ps1", import.meta.url));
  const child = spawn4(
    bin,
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", file, String(process.ppid)],
    { windowsHide: true, stdio: "pipe" }
  );
  let closed = false;
  let resolve2;
  let timer;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    resolve2?.("unknown");
    resolve2 = void 0;
    child.kill();
  };
  child.on("error", close).on("exit", close);
  child.stderr.resume();
  child.stdin.on("error", close);
  child.stdout.on("error", close);
  createInterface2({ input: child.stdout, crlfDelay: Infinity }).on("line", (line) => {
    if (!resolve2 || !windowState(line)) return close();
    clearTimeout(timer);
    const done = resolve2;
    resolve2 = void 0;
    done(line);
  });
  return {
    close,
    read: () => new Promise((done) => {
      if (closed || resolve2) return done("unknown");
      resolve2 = done;
      timer = setTimeout(close, 9800);
      child.stdin.write("state\n");
    })
  };
}
function createWindowHandler(lifetime, open2 = windows) {
  let active;
  let pending;
  let idle;
  const close = () => {
    clearTimeout(idle);
    active?.close();
    active = void 0;
    pending = void 0;
  };
  lifetime.addEventListener("abort", close, { once: true });
  return voiceHandler(
    WINDOW_TAG,
    80,
    async (msg, signal) => {
      if (lifetime.aborted || Object.keys(msg).length !== 1 || msg.op !== "state" && msg.op !== "watch")
        return;
      const monitor = active ??= open2();
      if (!monitor) return { ok: false };
      clearTimeout(idle);
      idle = setTimeout(close, 15e3).unref();
      if (msg.op === "watch") await delay(200, void 0, { signal });
      if (active !== monitor || signal.aborted || lifetime.aborted) return;
      if (pending) await pending;
      if (active !== monitor || signal.aborted || lifetime.aborted) return;
      const check = pending ??= monitor.read();
      const state = await check;
      if (pending === check) pending = void 0;
      if (active !== monitor || lifetime.aborted) return;
      if (state === "unknown") close();
      return { ok: true, state };
    },
    lifetime
  );
}

// src/audio/catalog.ts
var kws = "https://modelscope.cn/models/pkufool/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01/resolve/f360c3af05b218887669bf03d69d63042a1cd4e6/";
function zip(key2, size, hash) {
  const name2 = key2 === "tokens" ? "tokens.txt" : key2 + "-epoch-12-avg-2-chunk-16-left-64.int8.onnx";
  return { key: key2, name: name2, size, hash, urls: [kws + name2] };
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

// src/audio/zipformer.ts
var folder2 = "sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01-mobile";
var zipArchive = {
  url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/" + folder2 + ".tar.bz2",
  folder: folder2,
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

// src/audio/model-host.ts
var policy = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
var failure = (status) => new Response(null, { status, headers: policy });
function createModelHandler(lifetime, get = fetch) {
  const probe = voiceHandler(MODEL_PROBE_TAG, 64, async () => void 0, lifetime);
  return async (request2) => {
    const url = new URL(request2.url);
    const site = request2.headers.get("sec-fetch-site");
    const tag = request2.headers.get("x-xiaozhi-voice");
    if (tag === MODEL_PROBE_TAG && url.pathname === MODEL_PATH) return probe(request2);
    const mirror = tag === MODEL_VAD_TAG;
    const speaker = tag === MODEL_SPEAKER_TAG;
    const stream = tag === MODEL_STREAM_TAG;
    const vad = catalog.silero.parts[0];
    const voice = catalog.speaker.parts[0];
    const { size } = stream ? streamArchive : speaker ? voice : mirror ? vad : zipArchive;
    if (request2.method !== "POST" || url.pathname !== MODEL_PATH || url.search || !mirror && !speaker && !stream && tag !== MODEL_TAG || site !== null && site !== "same-origin" || Number(request2.headers.get("content-length")) !== 0 || request2.signal.aborted || lifetime.aborted)
      return failure(403);
    try {
      if ((await request2.arrayBuffer()).byteLength) return failure(400);
      const stop = new AbortController();
      const signal = AbortSignal.any([
        lifetime,
        request2.signal,
        stop.signal,
        AbortSignal.timeout(stream ? 6e5 : 4e4)
      ]);
      const opts = {
        method: "GET",
        redirect: "manual",
        signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store"
      };
      let response = await get(
        stream ? streamArchive.url : speaker ? voice.urls[0] : mirror ? vad.urls[1] : zipArchive.url,
        opts
      );
      if ((speaker || stream || !mirror) && [301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        const redirect = new URL(response.headers.get("location") || "");
        if (redirect.origin !== "https://release-assets.githubusercontent.com" || redirect.username || redirect.password || !redirect.pathname.startsWith("/github-production-release-asset/"))
          return failure(502);
        response = await get(redirect.href, opts);
      }
      if (response.status !== 200 || !response.body || Number(response.headers.get("content-length")) !== size) {
        await response.body?.cancel();
        return failure(502);
      }
      let received = 0;
      const reader = response.body.getReader();
      const body = new ReadableStream({
        async pull(controller) {
          try {
            signal.throwIfAborted();
            const { done, value } = await reader.read();
            if (done) {
              if (received !== size) throw Error();
              controller.close();
              return;
            }
            received += value.byteLength;
            if (received > size) throw Error();
            controller.enqueue(value);
          } catch {
            stop.abort();
            controller.error(new Error("模型下载中断"));
          }
        },
        cancel() {
          stop.abort();
          return reader.cancel().catch(() => {
          });
        }
      });
      return new Response(body, {
        headers: { ...policy, "content-type": "application/octet-stream", "content-length": String(size) }
      });
    } catch {
      return failure(502);
    }
  };
}

// src/device/host.ts
var localDir = storage("loopback");
function destination(target) {
  if (!isRecord(target)) return;
  if (target.kind === "official" && Object.keys(target).length === 1) return "official";
  if (target.kind !== "local" || typeof target.ota !== "string" || Object.keys(target).some((k) => !["kind", "ota", "wsPort"].includes(k)))
    return;
  const value = target.wsPort;
  if (value !== void 0 && (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 65535))
    return;
  try {
    const ota = localAddress(target.ota, "ota").url;
    return { ota, ...value ? { wsPort: value } : {} };
  } catch {
    return;
  }
}
var VoiceLink = class {
  client;
  key;
  activeTurn = 0;
  wakeText = false;
  closed = false;
  fault;
  connecting = true;
  #pending = [];
  #wake;
  #idle;
  #sent = 0;
  #audioDeadline = 0;
  constructor(key2, identity, factory) {
    this.key = key2;
    this.client = factory(identity, (event) => this.push(event));
    this.touch();
  }
  touch() {
    clearTimeout(this.#idle);
    if (!this.closed) this.#idle = setTimeout(() => this.close("expired"), 35e3).unref();
  }
  close(fault) {
    if (this.closed) return;
    this.fault = fault;
    this.closed = true;
    clearTimeout(this.#idle);
    this.client.disconnect();
    this.#pending = [];
    this.#wake?.();
  }
  push(evt) {
    if (this.closed || this.connecting && evt.type !== "catalog") return;
    if (this.#pending.length >= 320) {
      this.close("overflow");
      return;
    }
    if (evt.type === "state" && evt.phase !== "ready") this.#audioDeadline = 0;
    const event = evt.type === "audio" ? { type: "audio", data: Buffer.from(evt.bytes).toString("base64") } : evt;
    this.#pending.push({
      turn: evt.type === "state" || evt.type === "ended" || evt.type === "catalog" ? 0 : this.activeTurn,
      event
    });
    this.#wake?.();
  }
  async next(signal) {
    if (this.#wake || this.closed || this.connecting) return { ok: false };
    if (!this.#pending.length && !signal.aborted)
      await new Promise((resolve2) => {
        const wake = () => {
          clearTimeout(timer);
          this.#wake = void 0;
          signal.removeEventListener("abort", wake);
          resolve2();
        };
        const timer = setTimeout(wake, 6e3);
        this.#wake = wake;
        signal.addEventListener("abort", wake, { once: true });
      });
    if (this.closed || signal.aborted) return { ok: false, fault: this.fault };
    return { ok: true, events: this.#pending.splice(0, 40) };
  }
  apply(op, turn, payload) {
    if (this.closed || this.connecting) return false;
    if (op === "detect" && turn > this.activeTurn) {
      const device = this.client.turn;
      if (!this.wakeText || !device.detect || !validWakeWord(payload) || this.#audioDeadline) return false;
      this.#pending = this.#pending.filter((p) => !p.turn);
      this.activeTurn = turn;
      device.detect(payload);
      return true;
    }
    if (op === "listen" && turn > this.activeTurn) {
      this.client.turn.start();
      this.#pending = this.#pending.filter((p) => !p.turn);
      this.activeTurn = turn;
      this.#sent = 0;
      this.#audioDeadline = Date.now() + 18e3;
      return true;
    }
    if (turn !== this.activeTurn || turn < 1) return false;
    if (op === "abort") {
      if (payload !== void 0 && (!this.wakeText || payload !== "wake_word_detected")) return false;
      this.#audioDeadline = 0;
      this.client.turn.abort(payload);
      this.#pending = this.#pending.filter((p) => !p.turn);
      return true;
    }
    if (Date.now() > this.#audioDeadline) return false;
    if (op === "finish") {
      this.#audioDeadline = 0;
      this.client.turn.finish();
      return true;
    }
    if (op === "opus" && plainAudio(payload, 5464) && this.#sent < 255) {
      const bytes = Buffer.from(payload, "base64");
      if (!bytes.length || bytes.length > 4096) return false;
      this.client.turn.audio(bytes);
      this.#sent++;
      return true;
    }
    return false;
  }
};
function createDeviceHandler(lifetime, factory = (identity, send) => new XiaozhiClient(identity, send), identityFor = (target) => target === "official" ? officialIdentity() : loadIdentity(localDir)) {
  let link;
  lifetime.addEventListener(
    "abort",
    () => {
      link?.close();
      link = void 0;
    },
    { once: true }
  );
  return voiceHandler(
    DEVICE_TAG,
    maxDeviceBody,
    async (msg, signal) => {
      const { op, key: key2, turn } = msg;
      if (lifetime.aborted || typeof key2 !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key2) || typeof op !== "string")
        return;
      const exact = (...keys2) => Object.keys(msg).every((k) => k === "op" || k === "key" || keys2.includes(k));
      if (op === "connect") {
        const target = destination(msg.target);
        if (!exact("target")) return;
        if (!target && isRecord(msg.target) && msg.target.kind === "local")
          return { ok: false, message: "仅支持本机回环地址，例如 http://127.0.0.1:8003/xiaozhi/ota/" };
        if (!target) return;
        if (link && !link.closed) return { ok: false, message: "另一个设备正在通话，请先断开。" };
        let current2;
        try {
          current2 = link = new VoiceLink(key2, identityFor(target), factory);
        } catch {
          return { ok: false, message: "无法读取模拟设备配置。" };
        }
        const cancel = () => current2.close();
        signal.addEventListener("abort", cancel, { once: true });
        try {
          const status = await current2.client.connect(target);
          if (signal.aborted || current2.closed || lifetime.aborted) {
            current2.close();
            return { ok: false };
          }
          current2.wakeText = target === "official" && typeof current2.client.turn.detect === "function";
          current2.connecting = false;
          current2.touch();
          return {
            ok: true,
            status,
            ...current2.wakeText ? { wakeText: true } : {}
          };
        } catch (e) {
          current2.close();
          return {
            ok: false,
            message: e instanceof DeviceError ? e.message : "连接小智失败，请检查网络。",
            ...e instanceof DeviceError && e.code === "ACTIVATION" ? { activationRequired: true } : {}
          };
        } finally {
          signal.removeEventListener("abort", cancel);
        }
      }
      if (!link || key2 !== link.key) return { ok: false };
      if (link.closed) return { ok: false, ...op === "next" ? { fault: link.fault } : {} };
      if (op === "disconnect" && exact()) {
        link.close();
        link = void 0;
        return { ok: true };
      }
      if (op === "next" && exact()) {
        link.touch();
        return link.next(signal);
      }
      if (!["listen", "finish", "abort", "opus", "detect"].includes(op) || typeof turn !== "number" || !Number.isSafeInteger(turn) || turn < 1 || !(op === "opus" ? exact("turn", "data") : op === "detect" ? exact("turn", "word") && validWakeWord(msg.word) : op === "abort" ? exact("turn", "reason") && (msg.reason === void 0 || msg.reason === "wake_word_detected") : exact("turn")))
        return;
      try {
        const ok = link.apply(op, turn, op === "detect" ? msg.word : op === "abort" ? msg.reason : msg.data);
        if (ok) link.touch();
        return { ok };
      } catch {
        return { ok: false };
      }
    },
    lifetime
  );
}

// src/index.ts
var name = "geek-old-bai-xiaozhi-client";
var inject = ["connection"];
var operations = [OTA_LAST, OTA_ACTION, GET_CODE, CHECK_BINDING];
var confirmations = {
  [OTA_LAST]: OTA_LAST,
  [OTA_ACTION]: OTA_CONFIRM,
  [GET_CODE]: SHOW_CODE_ONCE,
  [CHECK_BINDING]: VERIFY_ONCE
};
function reply(value) {
  return Response.json(value, {
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}
function createOtaHandler(lifetime, query = queryOfficial, read2 = lastOfficial, activate = createActivationSession()) {
  let active = false;
  const next = /* @__PURE__ */ new Map();
  return async (request2) => {
    const { pathname, search } = new URL(request2.url);
    const action = operations.find((name2) => pathname === OTA_CHANNEL + "/" + name2);
    const denied = () => new Response(null, { status: 403 });
    if (request2.method !== "POST" || search || !action || request2.headers.get("x-xiaozhi-ota") !== confirmations[action] || request2.headers.get("sec-fetch-site") === "cross-site" || Number(request2.headers.get("content-length")) !== 0 || await request2.text() !== "" || request2.signal.aborted || lifetime.aborted)
      return denied();
    if (action === OTA_LAST) return reply(read2());
    if (active || Date.now() < (next.get(action) ?? 0)) {
      return reply({
        state: "failed",
        reason: "busy",
        httpStatus: null,
        elapsedMs: 0,
        checkedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const cancel = AbortSignal.any([request2.signal, lifetime]);
    active = true;
    next.set(action, Date.now() + (action === CHECK_BINDING ? verifyMs : refreshMs));
    try {
      if (action !== OTA_ACTION) {
        const result2 = activationReply(await activate(action, cancel));
        return cancel.aborted || !result2 ? denied() : reply(result2);
      }
      const result = await query(cancel);
      return cancel.aborted ? denied() : reply(result);
    } catch {
      return denied();
    } finally {
      active = false;
    }
  };
}
function apply(ctx) {
  const lifetime = new AbortController();
  const registry = new McpRegistry(lifetime.signal);
  const fetch2 = createOtaHandler(lifetime.signal);
  ctx.effect(
    () => () => lifetime.abort(),
    "geek-old-bai-xiaozhi-client: release speech, device and pending requests"
  );
  ctx.connection.fetch.register({
    path: WINDOW_PATH,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: createWindowHandler(lifetime.signal)
  });
  ctx.connection.fetch.register({
    path: companionPath,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: companionHandler(() => {
      const llm = ctx.get?.("llm");
      const defaults = ctx.get?.("agentDefaultModel");
      return llm ? { llm, current: () => defaults?.currentSelection() } : void 0;
    }, lifetime.signal)
  });
  ctx.connection.fetch.register({
    path: SPEECH_PATH,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: createSpeechHandler(
      lifetime.signal,
      void 0,
      () => typeof ctx.get === "function" ? ctx.get("speechToText") : void 0,
      () => typeof ctx.get === "function" ? ctx.get("textToSpeech") : void 0,
      new NativeModels(lifetime.signal)
    )
  });
  ctx.connection.fetch.register({
    path: DEVICE_PATH,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: createDeviceHandler(
      lifetime.signal,
      (identity, send) => new XiaozhiClient(identity, send, registry)
    )
  });
  ctx.connection.fetch.register({
    path: MODEL_PATH,
    methods: ["POST"],
    requestBody: "buffered",
    fetch: createModelHandler(lifetime.signal)
  });
  for (const action of operations) {
    ctx.connection.fetch.register({
      path: OTA_CHANNEL + "/" + action,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: fetch2
    });
  }
  ctx.provide("xiaozhiClient", {
    version: clientVersion,
    revision: voiceRevision,
    devicePath: DEVICE_PATH,
    speechPath: SPEECH_PATH,
    mcp: registry.api
  });
}
export {
  apply,
  createOtaHandler,
  inject,
  name
};
