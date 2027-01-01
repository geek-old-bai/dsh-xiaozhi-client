# 离线语音组件与模型来源

适用于本机 DSH 小智客户端 0.6.0。插件安装包中有推理库和许可文件。Silero、Zipformer、CAM++ 与 Kokoro 使用上游已训练好的模型，无需用户自行训练。插件不附模型权重、样例音频、用户声音或训练数据。

## 模型下载

优先复用已校验的本机缓存。仅在点击下载或实际启用所选模型时联网。每次需要下载时先访问官方源，连接失败、超时、大小或 SHA-256 不匹配时自动切换至下表的固定镜像。手动取消后不切换。所有下载均使用 HTTPS，不附带小智账号、设备密钥、唤醒词或音频。备用服务可见请求的模型路径和网络地址。

Silero 与唤醒模型使用 ModelScope。声纹、流式识别和 Kokoro 通过第三方 gh-proxy.com 镜像下载原始发行文件，文件长度和 SHA-256 必须与官方版本完全一致。前四类模型连续 12 秒没有下载数据即超时。流式模型每个来源的总时限为 600 秒，内存解包校验时限为 120 秒。Kokoro 只在语音设置中手动下载，每个来源连续 30 秒无数据或总计 30 分钟即超时。官方小智通话无需下载 Kokoro。

| 用途 | 官方首选 | 备用镜像 |
| --- | --- | --- |
| Silero VAD v6.3 | [snakers4/silero-vad 固定提交](https://raw.githubusercontent.com/snakers4/silero-vad/63d4a2a7bfce8cd9bb39ed8fa0afcb5236d73e01/src/silero_vad/data/silero_vad.onnx) | [42ailab 镜像固定版本](https://modelscope.cn/models/42ailab/Silero-VAD-ONNX/resolve/3488fc0e2f9fcbe3148f31de1978e7c3a7c5fb6a/silero_vad.onnx)，文件完全相同 |
| 中文热词 | [k2-fsa/sherpa-onnx 官方移动版压缩包](https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01-mobile.tar.bz2) | [pkufool 的完整量化版](https://modelscope.cn/models/pkufool/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01)，[固定版本词表](https://modelscope.cn/models/pkufool/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01/resolve/f360c3af05b218887669bf03d69d63042a1cd4e6/tokens.txt) | 
| 声纹 CAM++ · 中文 | [k2-fsa/sherpa-onnx 官方声纹模型](https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx) | [gh-proxy.com 镜像](https://gh-proxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx) |
| 流式 Zipformer · 中文 14M int8（实时草稿） | [k2-fsa/sherpa-onnx 官方归档](https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-zh-14M-2023-02-23.tar.bz2) | [gh-proxy.com 镜像](https://gh-proxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-zh-14M-2023-02-23.tar.bz2) |
| Kokoro v1.1-zh 多语种 fp32（可选本机朗读） | [k2-fsa/sherpa-onnx 官方归档](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_1.tar.bz2) | [gh-proxy.com 镜像](https://gh-proxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_1.tar.bz2) |

中文热词官方压缩包为 15,292,881 字节，先验证整包，再在内存中读取固定的四个文件范围并逐项校验。移动版保留原始浮点解码器。ModelScope 的另一组文件使用量化解码器，两种版本的结果可能略有差异。插件按套选用，禁止混用版本。流式 Zipformer 归档为 74,004,050 字节，解压后的 tar 为 81,356,800 字节，同样只按固定偏移取出四个 int8 文件并在主线程逐项校验，不执行归档中的任何路径或脚本。Kokoro 归档为 364,828,737 字节，解压后的 tar 为 426,915,840 字节，解包后约 407 MiB；安装时先校验整包，再解包并逐项核验关键文件，缓存在 `<DSH_HOME>/xiaozhi-tts/kokoro-multi-lang-v1_1`。缓存只保留已验证的权重和词表。下载清单由 `src/audio/model-sources.ts`、`src/audio/catalog.ts`、`src/audio/zipformer.ts`、`src/audio/stream-asr.ts` 和 `src/audio/kokoro-host.ts` 固定，界面不接受任意远程地址。

| 数据文件 | 固定 SHA-256 |
| --- | --- |
| Silero 两个来源 | `f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31` |
| 官方移动版 tar.bz2 | `b812a043aef628a6915f89cb9a94e55f8e87e89ff904b516f822d7e0a3e6de2b` |
| 移动版 encoder | `4ded45b30961270f2a9a64bede4569b324c36d4f3a772c1b35bb70a244150675` |
| 移动版 decoder | `fb581d6734511676e246e0dff2fea01b31b0913176cb3ca64576dbab0a177774` |
| 移动版 joiner | `f79760052b87239e325f0567c752ad3130b30d92effb847d4307743c20c59a24` |
| ModelScope encoder | `017af32f2c0138f931d05fbc009ee864295e910aff304f77d2f563815fc834fb` |
| ModelScope decoder | `fe53b8d6a07bc5373d1770649025a5a985c8fb3dab70323386a1b73aacba0546` |
| ModelScope joiner | `431de10b554f134ef8af320feea2db337e641290449a3d3f6cb6e5f5fd2c9c3d` |
| 两个版本的 tokens.txt | `72316508d9119696145abc6f1f8cdc46287535c34e5ce7e595f845cb1499cf2e` |
| CAM++ 声纹 `3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx` | `e6af4d4c444f3dab01d991bb9b7d5af98eb979e329f6c8880a19d5553561ed25` |
| 流式 Zipformer 官方 tar.bz2 | `2cbd71b640d9c37d3784f29367333a4577b0398b62e9deeed418170b081cba8b` |
| 流式 Zipformer int8 encoder | `1c556ea57cec304e55ec4b72e52c1cc098bb01476ed7d90f3de939fe126487b1` |
| 流式 Zipformer int8 decoder | `22f123bb8cba9b38974b3df18a3f45e7081f4985ebb2e075d9f21f618c468bbf` |
| 流式 Zipformer int8 joiner | `a7cf9d82757bdcf786059454495a9ca95e4bd7347f72473fc08d794475c36169` |
| 流式 Zipformer tokens.txt | `8b294db9045d6e5f94647f4c1eec1af4da143a75053c399611444b378ff966ac` |
| Kokoro v1.1-zh fp32 归档 | `6875844c082121da6e448dcb1e7f22f579042589e48611907a7d4913e88bed62` |
| Kokoro `model.onnx` | `99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f` |
| Kokoro `voices.bin` | `e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c` |

## 随包组件与改动说明

- [Sherpa-ONNX](https://github.com/k2-fsa/sherpa-onnx) 的 npm 包 `sherpa-onnx@2.0.4` 提供推理运行时。2026-12-29 本项目在打包时修改其加载器及 VAD/KWS 绑定，仅供浏览器 Worker 使用，改用内存文件系统，去除 Node 本地文件挂载并仅导出所需工厂；2026-12-31 新增 online recognizer 的 ASR 绑定导出。WASM 由源码 tag `v2.0.4` 重新编译：`wasm/wasm-common.cmake` 额外导出 7 个 speaker embedding C API，并把导出清单改为 `-sEXPORTED_FUNCTIONS=@file` 以避开 Windows 命令行长度上限；构建时把 Emscripten 5 的 `require("node:path")` 映射到 `path-browserify`。其余无改动。采用 Apache-2.0，详见 LICENSE-Sherpa-Zipformer.txt。中文热词 Zipformer 说明另见 Zipformer-README.md，流式 Zipformer 说明见 Streaming-Zipformer-README.md。ONNX Runtime 及其依赖说明见 LICENSE-ONNXRuntime.txt 和 ThirdPartyNotices-ONNXRuntime.txt。
- Kokoro 本机朗读使用 npm 原生模块 `sherpa-onnx-node@1.13.8`（Apache-2.0，预编译 N-API 包，含平台二进制）作为宿主侧推理运行时；它只在用户选择并实际使用离线朗读时懒加载。选择 `1.13.8` 是因为 2.x 的 espeak 回退行为不同，且该版本已在当前 DSH 安装中随语音输入提供。模型为 [Kokoro v1.1-zh / multi-lang v1.1](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) 的 fp32 权重（Apache-2.0，模型归档自带 README 见 Kokoro-README.md，许可文本见 LICENSE-Kokoro.txt）。本机合成，不上传朗读文本。int8 归档未提供：当前 CPU 实测慢于实时，不适合作为可选朗读引擎。
- 流式 Zipformer 使用 [csukuangfj/sherpa-onnx-streaming-zipformer-zh-14M-2023-02-23](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-zh-14M-2023-02-23) 的官方转换版中文 14M int8 权重（Apache-2.0，经 sherpa-onnx `asr-models` 发布归档取得；归档 README 见 Streaming-Zipformer-README.md，许可文本见 LICENSE-Sherpa-Zipformer.txt）。仅在本机陪伴显式启用「实时草稿」时用于显示局部转写；不发送给 DSH、不写入会话或日志，最终口令仍由 DSH 本地 SenseVoice（不可用时回退 Windows 受限识别）给出。
- 声纹模型为 [3D-Speaker](https://github.com/modelscope/3D-Speaker) 的 CAM++ 中文模型（Apache-2.0，经 sherpa-onnx 发布的 ONNX 版本，见 LICENSE-3D-Speaker.txt）。仅在本机提取 192 维声纹向量；原始录音不保存、不上传。声纹只用于区分已登记的说话人，不能用于身份验证，也不能单独作为支付、开锁或权限授予的依据。
- [Silero VAD](https://github.com/snakers4/silero-vad) 的许可见 LICENSE-Silero.txt。语音活动检测只判断是否像语音，不鉴别说话人、现场真人或录音。
- [WebRTC APM 的 WASM 封装](https://www.npmjs.com/package/@ai-ecoverse/wasm-webrtc-audio-processing) 提供本地 AEC3。封装和上游声明见 LICENSE-AEC3.txt、THIRD-PARTY-AEC3.md。AEC3 无需下载神经网络权重。
- 拼音转换使用 pinyin-pro。内存路径处理使用 path-browserify，解压使用 @foxglove/wasm-bz2 与 bzip2。库的许可和 tslib 声明随构建复制到 dist/licenses。npm 和 pnpm 的依赖版本分别由源码包中的 package-lock.json 和 pnpm-lock.yaml 锁定。

这些声明随插件保留。开发、分发或重新训练时，请分别检查推理库、权重、训练数据及新增素材的适用条款。
