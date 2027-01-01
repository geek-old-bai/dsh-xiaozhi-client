/* Generated from TypeScript. Edit src/ only. */
/*! dsh-xiaozhi-client | https://github.com/geek-old-bai/dsh-xiaozhi-client
 * Original code: Copyright (c) 2026 geek-old-bai. MIT License (see LICENSE).
 * Third-party components retain their own licenses. See THIRD_PARTY_NOTICES.md.
 */

// src/audio/native-inference.ts
import { createRequire as createRequire2 } from "node:module";
import { createReadStream as createReadStream2 } from "node:fs";
import { createHash } from "node:crypto";
import { join as join3 } from "node:path";

// src/audio/kokoro-host.ts
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import Bzip2 from "@foxglove/wasm-bz2";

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
var OTA_CHANNEL = "/api/dsh-xiaozhi-client";

// src/voice-contract.ts
var SPEECH_PATH = OTA_CHANNEL + "/local-speech";
var DEVICE_PATH = OTA_CHANNEL + "/voice-device";
var MODEL_PATH = OTA_CHANNEL + "/offline-model";
var clientVersion = package_default.version;

// src/speech.ts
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

// src/audio/kokoro-host.ts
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
var runtime;
var loading;
var queue = Promise.resolve();
function dataRoot() {
  return resolve(
    process.env.XIAOZHI_KOKORO_ROOT || join(process.env.DSH_HOME || join(homedir(), ".dsh"), "xiaozhi-tts")
  );
}
function modelDir() {
  const override = process.env.XIAOZHI_KOKORO_MODEL;
  return override ? resolve(override) : join(dataRoot(), folder);
}
function filesPresent(dir) {
  try {
    if (!existsSync(join(dir, "espeak-ng-data")) || !existsSync(join(dir, "dict"))) return false;
    for (const [name, size] of required) {
      const path = join(dir, name);
      if (!existsSync(path) || statSync(path).size !== size) return false;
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
    if (!existsSync(join(dataRoot(), marker))) return false;
    const record = JSON.parse(
      // The marker is written only after archive and every required file hash pass.
      // It is not a trust boundary: the model files still have to exist.
      readFileSync(join(dataRoot(), marker), "utf8")
    );
    return record.archive === kokoroArchive.hash && filesPresent(dir);
  } catch {
    return false;
  }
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
            model: join(dir, "model.onnx"),
            voices: join(dir, "voices.bin"),
            tokens: join(dir, "tokens.txt"),
            dataDir: join(dir, "espeak-ng-data"),
            dictDir: join(dir, "dict"),
            lexicon: join(dir, "lexicon-us-en.txt") + "," + join(dir, "lexicon-zh.txt"),
            lang: "multi",
            lengthScale: 1
          },
          debug: false,
          numThreads: 4,
          provider: "cpu"
        },
        ruleFsts: join(dir, "phone-zh.fst") + "," + join(dir, "date-zh.fst") + "," + join(dir, "number-zh.fst"),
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

// src/audio/native-models.ts
import { homedir as homedir2 } from "node:os";
import { join as join2 } from "node:path";
import { fileURLToPath } from "node:url";
var modelsDir = () => join2(
  process.env.DSH_HOME || join2(homedir2(), ".dsh"),
  "speech-to-text",
  "sensevoice",
  "models",
  "sensevoice-onnx"
);
var senseFiles = [
  ["model.int8.onnx", 239233841, "c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51"],
  ["tokens.txt", 315894, "f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc"]
];
var entry = fileURLToPath(
  new URL(
    import.meta.url.endsWith(".ts") ? "./native-inference.ts" : "./native-inference.js",
    import.meta.url
  )
);

// src/audio/native-inference.ts
var loading2;
async function recognizer() {
  const dir = modelsDir();
  for (const [file, size, expected] of senseFiles) {
    const hash = createHash("sha256");
    const reader = createReadStream2(join3(dir, file));
    let total = 0;
    for await (const chunk of reader) {
      total += chunk.length;
      if (total > size) throw Error("模型大小不符");
      hash.update(chunk);
    }
    if (total !== size || hash.digest("hex") !== expected) throw Error("SenseVoice 文件校验未通过");
  }
  const lib = createRequire2(import.meta.url)("sherpa-onnx-node");
  return lib.OfflineRecognizer.createAsync({
    featConfig: { sampleRate: 16e3, featureDim: 80 },
    modelConfig: {
      senseVoice: { model: join3(dir, senseFiles[0][0]), language: "auto", useInverseTextNormalization: 1 },
      tokens: join3(dir, senseFiles[1][0]),
      numThreads: 2,
      provider: "cpu",
      debug: 0
    }
  });
}
async function transcribe(pcm) {
  if (!Buffer.isBuffer(pcm) || pcm.length < 3200 || pcm.length > 48e4 || pcm.length % 2)
    return { ok: false };
  const samples = new Float32Array(pcm.length / 2);
  try {
    for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2) / 32768;
    const decoder = await (loading2 ??= recognizer());
    const stream = decoder.createStream();
    stream.acceptWaveform({ samples, sampleRate: 16e3 });
    const value = await decoder.decodeAsync(stream);
    const line = value.text?.trim();
    if (typeof line !== "string" || line.length > 480 || /[\p{Cc}\p{Cf}]/u.test(line)) return { ok: false };
    return { ok: true, asr: "sensevoice", text: line };
  } finally {
    pcm.fill(0);
    samples.fill(0);
  }
}
if (!process.send) throw Error("需要本地语音宿主");
process.once("disconnect", () => process.exit(0));
process.on("message", async ({ id, input }) => {
  let result;
  try {
    if (input.op === "prepare-asr") {
      await (loading2 ??= recognizer());
      result = { ok: true, asr: "sensevoice" };
    } else if (input.op === "asr") result = await transcribe(Buffer.from(input.data, "base64"));
    else if (input.op === "tts")
      result = await kokoroSpeak(input.text, input.language, input.slow, new AbortController().signal);
  } catch {
    if (input.op !== "tts") loading2 = void 0;
  }
  if (process.connected) process.send?.({ id, result: result ?? { ok: false } }, () => {
  });
});
