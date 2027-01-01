# dsh-xiaozhi-client 第三方声明

[项目地址](https://github.com/geek-old-bai/dsh-xiaozhi-client) · [自有代码的 MIT 许可](LICENSE)

本插件的自有代码由 geek-old-bai 以 MIT 许可提供。第三方库、素材、模型与数据保留各自的许可和署名。分发时请保留本文件、LICENSE、dist/LICENSE-WebRTC.txt 及 dist/licenses 目录。项目地址用于标示来源，不代表上游项目或服务提供方的认可。

## 语音与网络

- [Sherpa-ONNX](https://github.com/k2-fsa/sherpa-onnx) 的浏览器加载器及绑定在构建时适配了内存文件系统、路径和模块导出，WASM 增加声纹接口。具体改动、原生依赖 sherpa-onnx-node 和各可选模型的来源见 [语音组件说明](dist/licenses/NOTICE.md)。许可见 [Apache-2.0](dist/licenses/LICENSE-Sherpa-Zipformer.txt)、[ONNX Runtime](dist/licenses/LICENSE-ONNXRuntime.txt) 和 [相关依赖声明](dist/licenses/ThirdPartyNotices-ONNXRuntime.txt)。
- [libfvad / WebRTC](dist/LICENSE-WebRTC.txt) 通过 @echogarden/fvad-wasm 使用。回声消除使用 @ai-ecoverse/wasm-webrtc-audio-processing，见 [封装许可](dist/licenses/LICENSE-AEC3.txt) 和 [上游声明](dist/licenses/THIRD-PARTY-AEC3.md)。
- 其他随包依赖包括 [pinyin-pro](dist/licenses/LICENSE-pinyin-pro.txt)、[path-browserify](dist/licenses/LICENSE-path-browserify.txt)、[@foxglove/wasm-bz2](dist/licenses/LICENSE-foxglove-bz2.txt)、[bzip2](dist/licenses/LICENSE-bzip2.txt) 和 [tslib](dist/licenses/LICENSE-tslib.txt)（[声明](dist/licenses/NOTICE-tslib.txt)）。
- [ws](dist/licenses/LICENSE-ws.txt) 和 sherpa-onnx-node 由运行环境单独提供。安装包不含模型权重、用户语音或设备配置。另行下载或分发权重时应分别核对对应版本的许可。
