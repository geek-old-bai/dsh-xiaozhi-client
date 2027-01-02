<p align="center"><img src="./icon.svg" width="76" height="76" alt="Xiaozhi"></p>

<p align="center">
  <b>简体中文</b> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.ru.md">Русский</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a>
</p>

<h1 align="center">DSH 小智客户端</h1>

<p align="center">
  为 <a href="https://github.com/deepseek-ai/deepseek-harness">DeepSeek Harness</a> 插件接入小智语音通话，让用户能用一句话调用你提供的工具。
</p>

<p align="center">
  <code>@geek-old-bai/dsh-xiaozhi-client</code> · <code>0.6.12</code> · TypeScript · <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="#install">安装插件</a>　·　<a href="#voice">接入语音</a>　·　<a href="#mcp">注册 MCP 工具</a>　·　<a href="#privacy">数据与隐私</a>　·　<a href="#faq">常见问题</a>
</p>

![扩展示例。其他插件可以提供通话入口、注册 MCP 工具，由客户端连接官方服务并处理语音。](docs/assets/client-overview.svg)

> **安装后在哪里通话？** 打开 DSH 侧栏的 **小智客户端 → 小智官方**，点「语音对话」。首次使用请在「小智设备」中激活。安装 Skydive 后，同一界面增加「DSH 助手」。安装插件不会自动接通小智或开启麦克风。

[界面与功能模块规划](UI-PLAN.zh.md) · 任务回执也可以从 **DSH 设置 → 小智客户端** 管理，打开设置不会开启麦克风。

## 功能一览

### 切换服务

断开通话后，点击聊天面板左上角的 **小智官方 → 自建服务**，填写 OTA 地址并保存。再次点击该按钮即可切回官方。客户端会记住上次选择及自建地址。保存仅更改选择，开始通话或发送文字时才连接。

- 同机运行 xiaozhi-esp32-server 可填 `http://127.0.0.1:8003/xiaozhi/ota/`。局域网可换成服务器的内网 IPv4。公网使用 HTTPS。WebSocket 端口由 OTA 返回，使用同一主机，HTTPS 对应 WSS。无需在「本机测试」中另行连接。
- 自建服务支持在输入框按回车发送文字，Shift + Enter 换行。单独打字不开麦。通话时使用服务端的语音和 MCP 功能。自建服务连接失败不会切回官方。
- 仅填写信任的地址。自建服务的 `[device_call]` 可将前台与后台的脱敏回执写入服务端历史。在「小智设备 → 任务回执」可改为本机朗读或关闭主动上报。
- 自定义界面可调用 `panel.selectServer({ kind: 'selfHosted', ota: 'http://127.0.0.1:8003/xiaozhi/ota/' })` 或 `panel.selectServer({ kind: 'official' })`，通过 `panel.snapshot().server` 获取当前配置。

### 从侧栏开始官方对话

1. 打开「小智设备 → 设备激活」，获取六位激活码，在小智官方控制台提交六位码。保持激活页打开，客户端会自动检查绑定，无需再点检查按钮。已绑定设备可跳过这一步。
2. 回到「小智官方」。点击「本机草稿」展开输入框，内容只保留在当前面板，不发送，也不转成语音。只播放小智官方返回的声音。语音通话时可点「打断」停播，点「断开」结束通话。
3. 在「语音设置」选择唤醒词、说话检测、回声消除等选项。通话中该入口暂不可用，断开后可在「收音与回声」「唤醒与声纹」「朗读与模型」之间切换。保存后下次开麦生效。

**悬浮小智**　插件加载后显示「未连接」，麦克风关闭。点击机器人或「点击连接」即可拨号。接通后可拖动、唤醒、打断、打开面板或断开。切回 DSH 对话时通话继续。可在 **DSH 设置 → 小智客户端 → 通话设置** 或 **小智设备 → 通话设置** 隐藏机器人。隐藏后，后台通话仍保留麦克风状态和断开入口。

**待唤醒提示**　通话中连续等待默认 20 秒后回到待唤醒，麦克风仍在本地检测唤醒词。可在「语音设置 → 唤醒与应答」关闭自动提示。提示使用本机中文或英文语音，语音不可用时保持安静。挂断、暂停收音或手动打断不会触发提示。

**空闲保活**　默认 240 秒，可选 90 秒、10 分钟、30 分钟、60 分钟或「不因空闲挂断」。当前窗口的前后台任务全部结束后重新计时。关闭回执不影响保活。长时间保活会持续使用麦克风，离开前请挂断。服务端仍可能关闭连接。

**收到新回执时重连**　默认开启。仅在已接通的语音因空闲超时或意外掉线结束后生效。显示「等待回执」时，麦克风关闭，本机等待新的 DSH 任务结果。收到回执后自动连接同一服务并开启麦克风，保留新摘要供小智查询。主动上报关闭时不触发。手动断开、取消重连、切换服务或隐藏窗口会结束等待。初次启动不会自行拨号。重连失败不会反复拨号。

### 在自己的界面里和小智通话

把设备激活、拨号、唤醒和挂断接到你自己的按钮上。用户开启语音后，可以说“你好小智”唤醒，听到回复时也可以插话。客户端负责官方 OTA、WebSocket 连接和 Opus 音频传输。遇到短暂断线时，客户端会尝试恢复通话。

### 让小智调用你写的工具

> **你**　请用换算工具把 3 厘米换成毫米。<br>
> **示例插件**　收到 `{"cm":3}`，返回“30 毫米”。

`self.get_device_status` 查询设备连接和音频格式。独立扩展 `dsh_task_report` 查询当前 DSH 对话状态，在官方通话中默认启用。修改、取消等写操作由项目插件提供。

### 在本机检测语音，按需选择模型

默认使用 **Sherpa-ONNX** 检测中文唤醒词、**Silero VAD** 判断说话时段、**WebRTC AEC3** 处理回声。还可以启用声纹筛选、流式识别或 Kokoro 朗读。使用模型对话接口时，可以沿用 DSH 默认模型，也可以由调用方选择模型。

语音模型按需下载。官方通话需要联网，唤醒词检测在本机完成，通话语音会发送给小智。[模型来源与下载说明](models/NOTICE.md) · [数据发送范围](#privacy)

<a id="install"></a>

> **从源码安装**　Git 不跟踪 `dist/`。在[插件根目录安装依赖](#build)时，`prepare` 会自动构建并生成 `dist/`，随后运行自检，再将[本地目录添加到 DSH](#local)。

**后台通话**　桌面端默认开启「切换窗口或最小化时保留通话」。接通后，切换应用、切换 macOS 桌面或最小化 DSH 时，麦克风仍可收音。锁屏或休眠会关麦，无法核实桌面状态时暂停收音。可在语音设置中关闭此功能。

## 安装插件

**尚未发布到 npm。** 请从 Git、源码 ZIP 或本地目录安装。包名为 `@geek-old-bai/dsh-xiaozhi-client`，宿主插件 ID 为 `geek-old-bai-xiaozhi-client`，服务名仍为 `xiaozhiClient`。新旧版提供同名服务，请勿在同一配置中同时启用。

| 你要做什么 | 从这里开始 |
| --- | --- |
| 在 DSH 桌面端试用 | [解压源码](#zip) → [构建并自检](#build) → [添加本地目录](#local) |
| 在 DSH Web 版使用 | [构建并自检](#build) → [用 DSH 命令行安装](#cli) |
| 桌面端从 Git 仓库直接安装 | [粘贴 Git 地址](#git-url) |
| 修改代码或跟进更新 | [Git 克隆](#clone) → [构建并自检](#build) |

桌面版和 Web 版分别使用 `desktop` 和 `web` 配置。每份配置只启用一个同名客户端。如果已安装定制版，请在独立配置中试用，先确认界面插件兼容 0.6.12。以下命令使用 Windows PowerShell。

<a id="zip"></a>

### 第一步　准备源码

解压 ZIP，进入同时包含 `package.json`、`cordis.patch.yml` 和 `src` 的目录。已有源码目录可以直接开始构建。也可以从 GitHub 的 **Code → Download ZIP** 获取源码。

<a id="build"></a>

### 第二步　构建并自检

准备 Node.js 24 或更新版本，在插件根目录打开 PowerShell。选用 npm 或 pnpm 其中一种。如果想切换包管理器，请使用一份干净的源码目录。

**使用 npm（默认）**

```powershell
npm ci
npm run check
(Get-Location).Path
```

<details>
<summary><b>使用 pnpm（已验证 12.4.1）</b></summary>

```powershell
pnpm install --frozen-lockfile
pnpm check
(Get-Location).Path
```

</details>

看到以下结果，说明本地构建和四个接口的探测都已通过。最后一条命令会打印插件目录，桌面端安装时要用到它。

```text
PASS @geek-old-bai/dsh-xiaozhi-client 0.6.12 · 4/4 本地接口通过
```

自检在独立进程里运行，不开麦、不下载模型、不连接小智。要确认正在运行的 DSH 窗口已加载服务，请看[接入语音](#voice)。

<a id="local"></a>

### 第三步　添加到 DSH

**桌面版** 打开 **插件 → 添加插件 → 安装第三方插件**，选择或粘贴第二步打印的目录。确认目录下直接包含 `package.json`、`cordis.patch.yml` 和 `dist/`，再安装并检查 `@geek-old-bai/dsh-xiaozhi-client` 是否已启用。DSH 会链接到该目录，请保留它。

<a id="cli"></a>

**Web 版** 在刚才的目录运行以下命令。先检查 `dsh` 命令是否可用，再将插件安装到 `web` 配置。

```powershell
dsh --version
$pluginPath = (Get-Location).Path
dsh plugin --profile web add "$pluginPath"
dsh plugin --profile web list '@geek-old-bai/dsh-xiaozhi-client'
dsh web --dump-config | Select-String -SimpleMatch '@geek-old-bai/dsh-xiaozhi-client'
```

确认列表和配置里都有插件名后，运行 `dsh web`。如已有 Web 进程，先保存工作再重启它。若 PowerShell 限制运行 `dsh.ps1`，可用 `dsh.cmd`。这些命令只影响 Web 版，桌面配置由桌面应用管理。

### 检查更新与 DSH「发现」

从 0.6.1 起，在 **小智设备 → 版本更新** 查看已安装版本和最新稳定版，点「检查更新」手动刷新。发现新版后，「小智设备」和「版本更新」会显示蓝点。可查看更新内容或复制固定到该版本的 Git 安装地址。通话或 DSH 任务进行时，客户端会暂时禁用「打开插件管理」。

客户端从 `node_modules` 加载时默认每天自动检查，直接从本地源码目录加载时默认关闭。开关可随时更改。检查由 DSH 主机读取下方公开索引，不附带设备标识、激活码、录音、对话或任务摘要。插件只提示，不在后台安装。网络失败时保留上次成功读取的版本。

1. 打开 DSH **插件 → 实验性插件 → 自定义插件索引**，再到 **发现 → 添加索引源**。
2. 粘贴以下地址，也可以在客户端点「复制索引地址」。

   ```text
   https://raw.githubusercontent.com/geek-old-bai/dsh-xiaozhi-client/main/market/index.json
   ```

3. 在「发现」里搜索 **小智客户端**。从同一仓库的完整提交安装且有更高兼容版本时，点「更新」并确认。具体兼容性和安装权限由 DSH 判断。
4. 0.6.0 没有客户端提醒。若旧版以分支或非固定 Git 地址安装，且「发现」没有提供更新按钮，请先结束通话并保留设备数据，再移除旧插件，从「发现」安装。使用本地源码的用户仍按下方步骤拉取并构建。

维护者发布时，在提交更高版本的源码、锁文件与 `CHANGELOG.md` 后运行 `npm run market:index` 或 `pnpm run market:index`，单独提交生成的 `market/index.json`。索引引用前一份源码提交的完整哈希。两次提交都推送到 `main` 后才对外生效。无需发布 npm。

### 从 Git 安装

<a id="git-url"></a>

> **直接粘贴 Git 地址仅适用于支持 Git 依赖构建的环境。** 若安装器跳过 `prepare` 或缺少 `dist/index.js`，请[克隆仓库](#clone)，在源码目录安装依赖。若本机也禁用了安装脚本，请在自检前手动运行 `npm run build` 或 `pnpm build`。
>
> `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED` / `EALLOWSCRIPTS` — 若出现下列错误，请按上面的源码安装方式处理。

在 macOS 遇到 `ERR_PNPM_UNEXPECTED_STORE`（`v10` → `v11`）时，先[修复桌面插件目录](#repair-store)，再重试 Git 安装。

<details>
<summary><b>从 Git 地址安装到桌面版或 Web 版</b></summary>

1. 打开 **DSH → 插件 → 添加插件 → 安装第三方插件**。
2. 在地址栏粘贴完整的 Git 地址。

   ```text
   https://github.com/geek-old-bai/dsh-xiaozhi-client.git
   ```

3. 检查来源为 `geek-old-bai/dsh-xiaozhi-client`，确认安装。
4. 回到插件列表，确认 `@geek-old-bai/dsh-xiaozhi-client` 已启用。

如果当前 DSH 要求显式 Git 格式，可改用 `git+https://github.com/geek-old-bai/dsh-xiaozhi-client.git`。遇到 `Repository not found` 时请检查仓库是否已公开及账号权限。

**Web 版** 可用下面的命令代替本地目录安装，再按[上面的步骤](#cli)检查并启动。

```powershell
dsh plugin --profile web add github:geek-old-bai/dsh-xiaozhi-client
```

</details>

<a id="clone"></a>

<details>
<summary><b>克隆仓库并更新源码</b></summary>

在准备长期存放插件的目录执行以下命令。

```powershell
git clone https://github.com/geek-old-bai/dsh-xiaozhi-client.git
Set-Location .\dsh-xiaozhi-client
```

接着[构建并自检](#build)，再[添加到 DSH](#local)。后续更新时，先结束通话，在仓库目录执行 `git pull --ff-only`，再用原来的包管理器重新构建并自检。

</details>

<a id="voice"></a>

## 接入语音

### 复用或改造默认侧栏

前端插件声明 `inject: ['xiaozhiClient']`。在插件的 `apply(ctx)` 里注册界面，卸载时由 DSH 调用清理函数，恢复之前的界面。

```ts
import type { XiaozhiUI } from '@geek-old-bai/dsh-xiaozhi-client/ui'

const ui: XiaozhiUI = ctx.xiaozhiClient.ui
ctx.effect(() => ui.register({
  title: '小智对话',
  accent: '#2468c9',
  labels: { start: '和小智说话' },
  slots: {
    footer(element, panel) {
      return panel.subscribe(state => {
        element.textContent = state.phase === 'idle'
          ? '文字仅作草稿，语音通话需要麦克风。'
          : '已进入小智官方对话，点断开结束。'
      })
    },
  },
}))
```

`hidden` 可隐藏设备、设置、输入框和消息记录，对应 `binding`、`settings`、`text`、`transcript`。可用 `slots.header`、`slots.controls`、`slots.footer` 替换局部内容。完全重绘时使用 `render(root, panel, mountDefault)`，可在自己的容器中调用 `mountDefault(host)` 复用原对话。另嵌一份界面使用 `ui.mount(host, options)`，销毁时调用返回的函数。

同一侧栏以最后注册的界面为准。更换默认通话控件时会等待通话结束。自定义界面需保留挂断入口，使用 `panel.signal` 清理监听，不要记录激活码。详见 [TypeScript 接口](types/ui.d.ts)。

自带悬浮控件的插件可在 `ui.register` 的顶层选项中设置 `hidden: ['floating']`，并通过 `panel.snapshot().taskRunning` 读取任务状态。独立挂载的 `ui.mount` 仍在销毁时挂断。

### 隐藏侧栏入口和机器人

从 0.6.9 起，插件可单独控制两个入口。隐藏侧栏时保留已经打开的面板、草稿和共享通话。需要临时打开面板时，使用 DSH 设置中的「小智客户端 → 打开小智客户端」。机器人关闭后，后台通话期间仍有精简的麦克风控制按钮，挂断后消失。

```ts
ctx.effect(() => {
  const control = ui.controlVisibility?.({ sidebar: false, floating: true })
  if (!control) return () => {}
  // 修改时传入这一插件的完整偏好。省略的选项恢复默认。
  control.update({ sidebar: false, floating: false })
  return () => control.dispose()
})
```

每个扩展独立持有控制权，只有所有扩展都允许显示时入口才会出现。此接口不会改写用户的通话设置，也不会替用户打开已关闭的机器人。

### 直接调用语音服务

**在界面插件的前端入口**声明 `inject: ['xiaozhiClient']`，通过 `ctx.xiaozhiClient` 获取服务。把激活、拨号和挂断分别绑定到用户操作上。

| 用户操作 | 界面插件如何响应 |
| --- | --- |
| 打开语音面板 | 调用 `client.checkVoiceRoutes(signal)` 检查当前窗口是否已接通宿主。 |
| 第一次绑定 | 调用 `client.ota.check(signal)`，需要激活时再显示获取激活码的按钮。 |
| 点击通话 | 使用 `client.callCurrent(events)` 创建通话，保存返回的 `call`，调用 `await call.start()`。 |
| 查看连接状态和字幕 | 用 `events.state` 更新通话状态，`events.caption` 显示双方文字。 |
| 手动唤醒、打断或挂断 | 分别调用 `call.wakeNow()`、`call.interrupt()`、`call.close()`。 |

<details>
<summary><b>检测当前 DSH 窗口的语音服务</b></summary>

```ts
async function checkClient(ctx: {
  xiaozhiClient: {
    version: string
    checkVoiceRoutes(signal: AbortSignal): Promise<{ ok: boolean; message: string }>
  }
}) {
  const client = ctx.xiaozhiClient
  const result = await client.checkVoiceRoutes(AbortSignal.timeout(8000))
  return { version: client.version, ...result }
}
```

界面加载后执行 `const result = await checkClient(ctx)`。将 `result.message` 显示给用户。若 `result.ok` 为 `false`，先处理提示，再启用通话入口。

</details>

<details>
<summary><b>查询设备并完成激活</b></summary>

以下是调用方已拿到 `ctx.xiaozhiClient` 后的操作顺序。每个联网步骤应由用户主动触发。

| 用户操作 | 调用方执行 | 如何处理返回值 |
| --- | --- | --- |
| 查看上次检查 | `client.ota.last(signal)` | 读取本机记录。返回 `null` 表示没有记录。 |
| 检查官方设备 | `client.ota.check(signal)` | 联网查询 OTA。出现 `activation-required` 时显示获取激活码入口。 |
| 获取激活码 | `client.ota.activation('get-activation-code', signal)` | 仅在 `state === 'code'` 时临时显示六位码。用户在[小智官方控制台](https://xiaozhi.me/console/)输入。 |
| 检查绑定 | `client.ota.activation('check-device-binding', signal)` | `bound` 表示已绑定，`pending` 表示仍需等待。 |

默认激活页和自定义界面的 `panel.getCode()` 在收到六位码 3 秒后开始检查。每次查完再等 3 秒，遇到临时网络错误或限流时延长间隔。等待最多 5 分钟。绑定完成、取消等待、离开激活页或卸载时停止并清除激活码。自定义界面关闭激活区时可调用 `panel.cancelBinding()`。底层 `client.ota.activation()` 每次只请求一次。

这里 `client` 指 `ctx.xiaozhiClient`。每次操作创建独立的 `AbortController`，传入它的 `signal`，面板关闭时调用 `abort()`。不要把激活码写进日志。更多返回状态见 [激活协议](src/activation-contract.ts)。

</details>

<details>
<summary><b>观察本机唤醒状态</b></summary>

在界面插件的 `apply(ctx)` 内注册观察器。订阅本身不会开麦，关闭界面时自动退订。

```ts
const controller = new AbortController()
ctx.effect(() => () => controller.abort(), '释放小智状态订阅')
ctx.xiaozhiClient.observe((state) => {
  console.log(state.active ? state.wake : '麦克风已关闭')
}, controller.signal)
```

</details>

[通话事件与控制方法](src/device/live-call.ts) · [前端服务](src/service.ts) · [语音设置](src/audio/settings.ts)

<a id="mcp"></a>

## 注册 MCP 工具

官方通话建立后，宿主向小智提供已注册的工具。本机回环模拟连接保持 MCP 关闭。下面用一个单位换算工具演示完整的注册和注销过程。

把代码放在**第三方 DSH 插件的宿主端入口**。开发时将本仓库作为本地类型依赖，例如在你的插件目录执行 `npm install -D ../dsh-xiaozhi-client` 或 `pnpm add -D ../dsh-xiaozhi-client`。示例假设两个项目位于同一父目录。运行时在同一 DSH 配置中启用两个插件，由 DSH 注入服务。

```ts
import type { XiaozhiMcp } from '@geek-old-bai/dsh-xiaozhi-client/mcp'

export const name = 'example-unit-tools'
export const inject = ['xiaozhiClient']

export function apply(ctx: {
  xiaozhiClient: { mcp: XiaozhiMcp }
  effect(init: () => () => void, description?: string): void
}) {
  ctx.effect(() => ctx.xiaozhiClient.mcp.registerTool(
    {
      name: 'example.cm_to_mm',
      description: '把厘米换算成毫米',
      inputSchema: {
        type: 'object',
        properties: { cm: { type: 'number', description: '厘米数' } },
        required: ['cm'],
        additionalProperties: false,
      },
    },
    ({ cm }, { signal }) => {
      signal.throwIfAborted()
      if (typeof cm !== 'number' || !Number.isFinite(cm * 10)) throw Error()
      return `${cm * 10} 毫米`
    },
  ), '注册小智单位换算工具')
}
```

**验证方法** 启用示例后，下一次 `tools/list` 应列出设备状态和 `example.cm_to_mm`。在官方通话里说“请用单位换算工具把 3 厘米换成毫米”。如果小智发起 `tools/call`，参数为 `{"cm":3}`，工具将返回“30 毫米”。是否选择工具由小智决定。卸载示例后，DSH 会调用 `ctx.effect` 返回的注销函数，旧调用立即失效。若小智缓存了工具列表，重新连接可刷新目录。

### 工具限制与权限

- **注册** 每个宿主最多注册 31 个外部工具。名称以英文字母开头，可含字母、数字、点、下划线和短横线，最长 64 个字符。`self.` 为保留前缀，重复注册会抛错。
- **参数** 支持一层对象和最多 16 个字段。字段支持 `string`、`number`、`integer`、`boolean` 和 `enum`，用 `required` 标记必填项。未声明的参数会被拒绝。
- **调用** 外部工具需先被发现。用户说完后、本轮结束前才接受调用，每轮每个工具限一次。单独唤醒和字幕均不会执行工具。处理函数应在 5 秒内返回 1 到 2048 个字符的文本。中断、超时或卸载会触发 `signal`，异步操作应传递该信号并停止后续处理。
- **权限和数据** 工具名称、描述、参数定义和成功返回的文本会发送给小智。只安装可信插件。项目插件负责权限检查、用户确认与结果脱敏。注销无法撤销已经完成的操作。

[查看 MCP 注册类型](types/mcp.d.ts) · [工具调用测试](tests/mcp.test.ts)

<a id="privacy"></a>

## 界面和播报语言

在 DSH「设置 → 通用 → 语言」切换语言。侧栏、主要控件和任务回执跟随 DSH，切换时保留当前通话、草稿和聊天原文。支持中文、英文、日文、西班牙文、法文、德文、俄文、葡萄牙文。若宿主提供韩语，也能切换到韩语。部分高级选项回退到英文，未收录的诊断信息保留原文。

排队的回执在读取时使用当前语言标明会话来源和完成状态。摘要保留 DSH 原文，工具说明提示小智用当前语言转述。插件不额外调用翻译服务。实际发音取决于官方智能体和音色。界面语言不会切换唤醒模型或安装系统语音。

自定义界面可通过 `xiaozhiClient.ui.locale.current()` 获取语言，通过 `subscribe(fn)` 订阅变更。返回的函数用于取消订阅。调用 `text(中文原文, 词典)` 可复用翻译。扩展词典以中文原文为键，译文数组依次为 `en, ja, es, fr, de, ru, pt, ko`。自定义插槽、聊天记录和草稿由调用方管理。

## 激活时的设备名称

独立客户端的官方 OTA 请求使用 `xiaozhi-desktop` 作为应用名称、设备板型与板名。控制台可能保留首次绑定时的备注。请勿为了改名删除本地模拟设备身份或重新绑定。

## 任务回执 MCP

**问内容时可以直接说“请读一下当前任务的摘要”。** 如果只关心运行数，可以说“现在有几个工作区”。小智返回的工具标记会在回答上方折叠显示。展开「查询任务状态」可以检查工具名。字幕标签本身不证明工具执行成功。外部界面可选用 `ui.toolCaption?.(raw, streaming)` 获取本地化标签、工具名称和纯正文。

**官方通话默认本机朗读。** 前台或后台会话结束一轮时，插件等小智空闲后在本机依次朗读脱敏短摘要。插话会停止朗读。自动朗读不会向官方发送摘要或合成音频，也不会消耗 MCP 未读回执。自建服务默认用 `[device_call]` 发送文字，服务端可能保存摘要。

进入 **DSH 设置 → 小智客户端 → 任务回执** 可更改回执方式。官方和自建服务分别记住选择。手动给官方选择「小智文字」后，客户端仅尝试一次 `type=text`，官方实测未确认送达，不自动补读。关闭「空闲时主动上报」可保留 MCP 查询。升级保留旧版明确选择和已关闭的开关。

| 说法 | `dsh_task_report` 参数 | 返回内容 |
| --- | --- | --- |
| 所有工作区有哪些任务在跑？ | `{"scope":"all"}` | 总会话数、运行数和按工作区分组的计数，优先列出运行中的组 |
| 第二个工作区呢？ | `{"scope":"workspace","workspace":2}` | 指定组的运行数与总数 |
| 请读一下当前任务的摘要 | `{"scope":"summary"}` | 优先当前会话的脱敏短摘要。明确指定当前对话而焦点不唯一时请先选定会话 |
| 当前对话怎么样了？ | `{"scope":"current"}` | 查询当前会话状态。焦点不唯一时提示无法确定目标 |
| 读取下一条未读任务回执 | `{"scope":"unread"}` | 依次取一条，含后台任务 |
| 刚才完成的任务结果是什么？ | `{"scope":"latest"}` | 最近一条脱敏摘要，可能来自后台。可重复查询，不消耗未读数 |

同一轮可以先取得统计，再查任务摘要。工作区汇总、摘要、当前状态或未读回执分别限制调用次数。明确要求读摘要时，客户端可依据这句话的转写纠正误选的统计范围。小智仍需主动发起 MCP 查询，字幕本身不能触发查询。

**查询通话前的结果**　明确查询摘要且缺少对应回执时，客户端可按需读取当前已加载会话最近 512 条事件内的最后一轮，要求轮次完整、用户输入可核对。只返回脱敏短摘要，不加入自动播报队列，不扫描磁盘、归档或其他工作区。关闭回执可停用此工具。指定工作区与当前焦点不一致时，请先打开目标会话。

工作区编号按 DSH 返回顺序从 1 开始。重复归属按首个工作区计，未归属会话按目录在本机归组。排除未运行的空白和归档会话。汇总不发送目录、标题或会话标识。汇总最多显示当前组和其他五组，单组明细支持前 128 组。运行数来自 DSH 会话状态，不表示计划内的待办数。空闲也可能是任务被中止。切换会话不会消耗未读数。

扩展可用 `client.taskReports.delivery('local')` 或 `delivery('xiaozhi')` 切换去向。兼容开关 `client.taskReports.localReadout(false)` 关闭自动上报，传入 `true` 恢复。使用 `use('custom')` 或 `use('off')` 时，内置上报与查询一起停用。

**macOS 朗读排查。** Kokoro 通过 Sherpa CPU 推理，支持 arm64 和 x64 的原生依赖。请在「朗读与模型」选择引擎后点「试听」。文件校验通过仅代表模型已下载。若缺少对应架构依赖，重新安装插件时需保留可选包。插件只给本地推理子进程配置动态库目录。详见 [Sherpa Node 示例](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/README.md)。

工具只返回状态及脱敏短摘要，不包含工具参数、推理、附件和原始日志。命中敏感信息过滤时只报状态。过滤无法识别所有隐私，官方可能保存工具回应。未调用工具、查询被取消或同步写入失败时回执仍在。未读数减少表示已响应查询，不能证明官方已播放声音。

在 **小智设备 → 任务回执** 关闭回执，重新开启在下次通话生效。自动重连短暂保留同一通话的回执，挂断或关闭回执会清空队列。不会自动补播历史。

扩展插件可在前端注册时选择策略。使用 `client` 复用客户端，`off` 禁用，`custom` 由扩展负责订阅和注册自己的工具。卸载后恢复原策略。通话前配置，再次开启需重新拨号。

```ts
ctx.effect(() => ctx.xiaozhiClient.taskReports.use('custom'))
```

## 数据与隐私

- 首次使用所选离线模型时，调用方可触发下载。安装包不含模型权重。优先使用已校验的缓存，缺少模型时先从官方源下载。失败后，语音检测和唤醒自动切换到 ModelScope，声纹、流式识别和 Kokoro 自动切换到 gh-proxy.com。下载源、校验值和模型许可见 [模型说明](models/NOTICE.md)。
- 官方唤醒默认发送匹配到的唤醒词文字。唤醒后的官方通话会向小智服务发送语音。注册外部工具后，调用结果也会发送给小智。
- 本机语音处理可以和云端模型组合使用。若选择云端模型，对话文本和必要的上下文会交给相应提供方。
- 设备身份保存在 `DSH_HOME/dsh-xiaozhi-client/`，未设置 `DSH_HOME` 时位于用户目录的 `.dsh/dsh-xiaozhi-client/`。官方设备与本机模拟设备分开存放。请勿提交设备配置、激活码、令牌或录音。

<a id="faq"></a>

## 常见问题

<a id="repair-store"></a>

### Mac 上使用系统声音

在 Mac 上解压源码，在包含 `package.json` 的目录打开终端，使用 Node.js 24 或更高版本执行以下命令。

```bash
npm ci
npm run check
node --test tests/mac-speech.test.ts
```

第三条命令会用本机声音合成一句固定问候并检查音频格式，不开麦、不拨号。请检查 `native macOS say` 测试是否通过或跳过。若没有普通话声音，请参照 [Apple 的系统声音说明](https://support.apple.com/zh-cn/guide/mac-help/mchlp2290/mac) 下载普通话声音。再次打开 DSH 时，在插件管理中仅保留一份小智客户端，添加刚才构建好的本地目录。

在「语音设置 → 朗读与模型」选择系统声音或 Kokoro 并试听。本机回执朗读支持中文和英文。朗读失败时仍可向小智查询。官方语音对话本身无需本地 TTS。[公开设备协议](https://github.com/78/xiaozhi-esp32/blob/main/docs/websocket.md) 将 `listen/detect` 定义为唤醒通知。官方模式下 `panel.send(text)` 返回 `false` 并提示，不拨号、不自动重试。

Sherpa 唤醒门槛默认为 **0.35**。旧配置的 0.50 会迁移到 0.35，其他阈值保留。如需保留 0.50，可重新选择并保存。声纹和人声过滤门槛独立设置。

开启「仅发送已录入说话人」后，检测到人声时保持播报音量，等整句声纹通过后再接受插话。等待回复或播报时使用已设置的声纹门槛和 0.50 中较高的一项。短句额外提高 0.10，最高为 0.95。普通对话保留设定的门槛。声纹可能误判，不能用作身份认证。

若本机旧版接口拒绝回执参数，客户端会用基础连接参数再试一次。兼容模式可以通话，任务回执暂不可用。若提示 `HTTP 400 · probe`，请先确认已构建并只加载一份客户端。若是 `HTTP 400 · connect`，请确认面板和宿主来自同一份构建。

### macOS 安装时提示 ERR_PNPM_UNEXPECTED_STORE

如果报错中的目录是 `~/.dsh/profiles/desktop/node_modules`，旧存储为 `v10`、新存储为 `v11`，请先保存工作，按 ⌘Q 完全退出 DSH。下载并解压本项目源码，在项目根目录执行以下命令，无需预先安装插件。

```bash
bash scripts/repair-desktop-store.command
```

工具使用桌面版内置的 Node 和 pnpm，把原依赖和配置备份到桌面配置目录下的 `.xiaozhi-store-backup-*`，按锁文件重装依赖并跳过安装脚本。若安装或校验失败，工具会尝试恢复原目录。修复完成后打开 DSH，再次[从 Git 安装](#git-url)。请保留备份，确认原有插件正常后再处理。

默认处理 `~/.dsh/profiles/desktop`。已设置 `DSH_HOME` 时以它为准。工具不修改全局 pnpm 配置。其他目录或版本的冲突请参阅 [pnpm 错误说明](https://pnpm.io/errors#err_pnpm_unexpected_store)。

<details>
<summary><b>安装后没有按钮、依赖缺失或模型没有响应</b></summary>

| 现象 | 处理方式 |
| --- | --- |
| 安装后没有耳机按钮 | 侧栏「小智客户端」自带对话。输入框旁的「小智通话」由 Skydive 提供。 |
| 安装框提示 npm 404 | 请用完整 Git 地址或本地目录。当前未发布 npm 包。 |
| `Cannot find package` 或接口返回 404 | 在源码目录执行 `npm ls --omit=dev` 或 `pnpm list --prod`。若缺少依赖，用原来的包管理器重新[构建并自检](#build)。 |
| 自检通过，DSH 里仍报版本不一致 | 核对当前配置链接的目录和上层插件版本，保存工作并结束通话后重新加载 DSH。 |
| 首次启用离线模型没有响应 | 检查模型下载进度、网络和缓存。插件不随包分发权重。 |

</details>

<details>
<summary><b>为什么能查设备状态，却查不到 DSH 任务？</b></summary>

`self.get_device_status` 只读设备信息。问“现在任务做成什么样了”时，小智可调用 `dsh_task_report` 获取当前对话的状态和本次通话期间收到的最近结果。

</details>

<details>
<summary><b>开发与测试命令</b></summary>

| 操作 | npm | pnpm |
| --- | --- | --- |
| 类型检查 | `npm run typecheck` | `pnpm typecheck` |
| 构建 | `npm run build` | `pnpm build` |
| 本地接口自检 | `npm run check` | `pnpm check` |
| 完整测试 | `npm test` | `pnpm test` |

完整测试会先构建并自检，再使用本机模拟数据运行测试。构建脚本会校验语音运行库并生成 `dist`。修改依赖时请同步更新两份锁文件，并分别验证安装和测试。

</details>

## 许可

Copyright (c) 2026 geek-old-bai · [MIT](LICENSE) · [项目仓库](https://github.com/geek-old-bai/dsh-xiaozhi-client)

自有代码允许商用、修改和再分发，请保留版权和许可声明。第三方库和模型分别遵循各自的许可，详见 [第三方声明](THIRD_PARTY_NOTICES.md)。本项目为独立开发的客户端插件。
