<p align="center"><img src="./icon.svg" width="76" height="76" alt="Xiaozhi"></p>

<p align="center">
  <a href="README.md">简体中文</a> · <b>English</b> · <a href="README.ja.md">日本語</a> · <a href="README.ru.md">Русский</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a>
</p>

<h1 align="center">Xiaozhi Client for DSH</h1>

<p align="center">
  Add Xiaozhi voice calls to a <a href="https://github.com/deepseek-ai/deepseek-harness">DeepSeek Harness</a> plugin and let people use your tools by voice.
</p>

<p align="center">
  <code>@geek-old-bai/dsh-xiaozhi-client</code> · <code>0.6.12</code> · TypeScript · <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="#install">Install</a> · <a href="#voice">Voice integration</a> · <a href="#mcp">MCP tools</a> · <a href="#privacy">Privacy</a> · <a href="#faq">FAQ</a>
</p>

![A UI plugin handles calls. A project plugin registers MCP tools. The client connects to Xiaozhi, processes audio and routes tool calls.](docs/assets/client-overview.en.svg)

> **Where is the call button?** Open **小智客户端** in the DSH sidebar. Select **小智官方** to start a voice call. **小智设备** handles activation and OTA checks. Skydive adds **DSH 助手** in the same panel. Installing the client never starts a call or opens the microphone.

## What you can build

### Check for updates

When disconnected, click **Xiaozhi → Self-hosted** at the top left. Enter only the OTA URL (for example, `http://127.0.0.1:8003/xiaozhi/ota/`) and save. The client remembers the selection and gets the WebSocket port from OTA. Use HTTPS and same-host WSS for public servers. With xiaozhi-esp32-server you can type without opening the mic. During voice calls, enabled readouts send filtered summaries to the server for playback and chat history. Switch back to Xiaozhi to keep typed text as a local draft.

From 0.6.1, open **Device → Updates** to check manually or change the daily check. Installed copies loaded from `node_modules` default to daily checks. Source builds outside that directory default to manual checks. The host reads only the public version index on GitHub. It sends no voice, device ID or task data and never installs an update automatically.

Enable custom plugin indexes in DSH and add `https://raw.githubusercontent.com/geek-old-bai/dsh-xiaozhi-client/main/market/index.json` under **Plugins → Discover**. DSH can update a compatible release pinned to a full commit from the same repository. Older unpinned copies may require a one-time reinstall through Discover. You can also copy the pinned Git install URL from the client when a new version is available.

### Talk to Xiaozhi from your own interface

The floating robot appears when the plugin loads. Click it to connect. Hide it in **Call settings**. The microphone stays off until you start a call. During a background call, a microphone control lets you disconnect even if you hide the robot.

The idle timer defaults to 240 seconds. Change it or disable it under **Call settings**. It restarts after all foreground and background tasks finish. The server may still disconnect. Extensions can read `panel.snapshot().taskRunning`.

Extensions can call `ui.controlVisibility?.({ sidebar: false, floating: false })` to hide both entries without ending the shared call. Dispose the returned control to restore the previous settings. Disposing an independent `ui.mount` ends its call.

**Reconnect on new reports** is enabled by default. After an idle timeout or dropped voice call, the client waits locally with the microphone off. A new task report reconnects to the same service and enables the microphone. Hanging up, hiding the window or turning off automatic reports cancels the wait. Ask Xiaozhi to use `dsh_task_report` with `latest` for the most recent summary, including background tasks.

Wire up activation, calling, wake and hang-up controls. After enabling voice, say “你好小智” to wake Xiaozhi. You can interrupt a reply by speaking. The client handles official OTA requests, WebSocket connections and Opus audio, and tries to reconnect after a brief outage.

### Give Xiaozhi a tool

> **You**　Use the conversion tool to convert 3 centimeters to millimeters.<br>
> **Example plugin**　Receives `{"cm":3}` and returns “30 mm”.

`self.get_device_status` reports device connectivity and audio format. `dsh_task_report` reads the current DSH conversation status. Project plugins provide task controls.

### Detect speech locally and choose your models

The defaults are **Sherpa-ONNX** for the Chinese wake phrase, **Silero VAD** for speech detection and **WebRTC AEC3** for echo cancellation. Optional features include speaker verification, streaming recognition and Kokoro speech synthesis. Chat can use the DSH default model or one selected by the calling plugin.

Speech models download on demand. Wake detection runs locally. Official calls require a network connection and send audio to Xiaozhi. [Model sources and downloads](models/NOTICE.md) · [Data sharing](#privacy)

<a id="install"></a>

> **Install from source** — Git excludes `dist/`. [Install dependencies](#build) in the plugin root to generate it automatically via `prepare`. Run the check, then [add the local directory to DSH](#local).

**Background calls** are on by default in the desktop app. During a call the microphone stays active when you switch apps or macOS Spaces, or minimize DSH. Locking the screen or putting the computer to sleep turns it off. Input pauses if the desktop session cannot be verified. You can turn this feature off in voice settings.

## Installation

**No npm release yet.** Use Git, a source ZIP or a local folder. The package is `@geek-old-bai/dsh-xiaozhi-client` and the host plugin ID is `geek-old-bai-xiaozhi-client`. Both this and the legacy client provide `xiaozhiClient`. Enable only one per profile.

| Goal | Steps |
| --- | --- |
| Try DSH Desktop | [Extract](#zip) → [Build and check](#build) → [Add the folder](#local) |
| Use DSH Web | [Build and check](#build) → [Install with the CLI](#cli) |
| Install directly from Git on desktop | [Paste a Git URL](#git-url) |
| Develop or track updates | [Clone](#clone) → [Build and check](#build) |

Desktop and Web use separate `desktop` and `web` profiles. Enable only one copy per profile. If you have a customized client, try a separate profile and check that your UI plugin supports 0.6.12. Commands below use Windows PowerShell.

<a id="zip"></a>

### 1. Prepare the source

Extract the ZIP and open the folder containing `package.json`, `cordis.patch.yml` and `src`. Skip extraction if you already have the source. You can also use **Code → Download ZIP** on GitHub.

<a id="build"></a>

### 2. Build and check

Use Node.js 24 or later. Open PowerShell in the plugin root. Choose npm or pnpm. Use a clean source folder when switching package managers.

**npm (default)**

```powershell
npm ci
npm run check
(Get-Location).Path
```

<details>
<summary><b>pnpm (tested with 12.4.1)</b></summary>

```powershell
pnpm install --frozen-lockfile
pnpm check
(Get-Location).Path
```

</details>

The following output means the build and all four local endpoint checks passed. The final command prints the folder path to use on desktop.

```text
PASS @geek-old-bai/dsh-xiaozhi-client 0.6.12 · 4/4 本地接口通过
```

The check runs in a separate process without opening the microphone, downloading models or contacting Xiaozhi. To verify the service in a running DSH window, see [Voice integration](#voice).

<a id="local"></a>

### 3. Add the plugin to DSH

**Desktop** Open **Plugins → Add plugin → Install third-party plugin**. Select or paste the folder from step 2. Check that it directly contains `package.json`, `cordis.patch.yml` and `dist/`. Install and verify that `@geek-old-bai/dsh-xiaozhi-client` is enabled. Keep the folder in place as DSH links to it.

<a id="cli"></a>

**Web** In the same directory, check that `dsh` is available and add the plugin to the `web` profile.

```powershell
dsh --version
$pluginPath = (Get-Location).Path
dsh plugin --profile web add "$pluginPath"
dsh plugin --profile web list '@geek-old-bai/dsh-xiaozhi-client'
dsh web --dump-config | Select-String -SimpleMatch '@geek-old-bai/dsh-xiaozhi-client'
```

Once the plugin appears in both the list and the configuration, run `dsh web`. Save your work before restarting an existing Web process. Use `dsh.cmd` if PowerShell blocks `dsh.ps1`. These commands affect only Web. The desktop app manages its own profile.

### Install from Git

<a id="git-url"></a>

> **Direct Git installation requires a package manager that builds Git dependencies.** If it skips `prepare` or `dist/index.js` is missing, [clone the repository](#clone) and install dependencies locally. If lifecycle scripts are disabled, run `npm run build` or `pnpm build` before checking.
>
> `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED` / `EALLOWSCRIPTS` — Use the source installation steps above for these errors.

If Git installation on macOS reports `ERR_PNPM_UNEXPECTED_STORE` (`v10` → `v11`), quit DSH with ⌘Q. From the source root, run `bash scripts/repair-desktop-store.command` and retry. The tool backs up desktop dependencies and uses the bundled pnpm with the existing lockfile.

<details>
<summary><b>Use a Git URL on desktop or Web</b></summary>

1. In DSH, open **Plugins → Add plugin → Install third-party plugin**.
2. Paste the full Git URL.

   ```text
   https://github.com/geek-old-bai/dsh-xiaozhi-client.git
   ```

3. Verify the source is `geek-old-bai/dsh-xiaozhi-client` and confirm.
4. Check that `@geek-old-bai/dsh-xiaozhi-client` is enabled in the plugin list.

If DSH needs an explicit Git scheme, use `git+https://github.com/geek-old-bai/dsh-xiaozhi-client.git`. For `Repository not found`, check repository visibility and your access.

**Web** Use the command below instead of adding a folder. Then [verify and start Web](#cli).

```powershell
dsh plugin --profile web add github:geek-old-bai/dsh-xiaozhi-client
```

</details>

<a id="clone"></a>

<details>
<summary><b>Clone and update the source</b></summary>

Run these commands where you want to keep the plugin.

```powershell
git clone https://github.com/geek-old-bai/dsh-xiaozhi-client.git
Set-Location .\dsh-xiaozhi-client
```

[Build and check](#build), then [add to DSH](#local). For updates, end any call, run `git pull --ff-only` in the repository and repeat the build and check with the same package manager.

</details>

<a id="voice"></a>

## Voice integration

Declare `inject: ['xiaozhiClient']` in the **UI plugin’s frontend entry point**. Access the service through `ctx.xiaozhiClient`. Bind activation, calling and hanging up to user actions.

| User action | UI plugin response |
| --- | --- |
| Open voice panel | Check the host connection with `client.checkVoiceRoutes(signal)`. |
| Pair for the first time | Run `client.ota.check(signal)`. Show the code request button only if activation is required. |
| Start a call | Keep the `call` returned by `client.callCurrent(events)` and run `await call.start()`. |
| Check status and captions | Use `events.state` for call state and `events.caption` for both speakers’ text. |
| Wake, interrupt or hang up | Call `call.wakeNow()`, `call.interrupt()` or `call.close()` respectively. |

<details>
<summary><b>Check voice services in the current DSH window</b></summary>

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

After the UI loads, run `const result = await checkClient(ctx)` and display `result.message`. If `result.ok` is `false`, resolve the issue before enabling calls.

</details>

<details>
<summary><b>Check and activate a device</b></summary>

After obtaining `ctx.xiaozhiClient`, follow this sequence. Let the user initiate each network request.

| Action | Method | Result |
| --- | --- | --- |
| Last check | `client.ota.last(signal)` | Read the local record. `null` means none exists. |
| Check official device | `client.ota.check(signal)` | Query OTA online. Show the code button for `activation-required`. |
| Request code | `client.ota.activation('get-activation-code', signal)` | Only display the six-digit code temporarily when `state === 'code'`. Enter it in the [Xiaozhi console](https://xiaozhi.me/console/). |
| Check pairing | `client.ota.activation('check-device-binding', signal)` | `bound` means paired. For `pending`, wait. |

The built-in activation panel and `panel.getCode()` check pairing every three seconds after receiving a code, backing off on transient errors. Checks stop on completion, cancellation, dismissal or after five minutes. Custom panels can call `panel.cancelBinding()` to stop. Low-level OTA calls remain single requests.

Here `client` is `ctx.xiaozhiClient`. Create an `AbortController` for each operation, pass its `signal` and call `abort()` when the panel closes. Never log activation codes. See the [activation contract](src/activation-contract.ts).

</details>

<details>
<summary><b>Observe local wake state</b></summary>

Register the observer in the UI plugin’s `apply(ctx)`. Subscribing leaves the microphone off. The effect cleans up on disposal.

```ts
const controller = new AbortController()
ctx.effect(() => () => controller.abort(), 'Release Xiaozhi subscription')
ctx.xiaozhiClient.observe((state) => {
  console.log(state.active ? state.wake : 'Microphone off')
}, controller.signal)
```

</details>

[Call events and controls](src/device/live-call.ts) · [Frontend service](src/service.ts) · [Voice settings](src/audio/settings.ts)

<a id="mcp"></a>

## Register MCP tools

During official calls, the host exposes registered tools to Xiaozhi. MCP stays disabled for local loopback simulations. This example registers a unit converter and removes it on unload.

Put this code in the **host entry point of a third-party DSH plugin**. With both projects in the same parent directory, run `npm install -D ../dsh-xiaozhi-client` or `pnpm add -D ../dsh-xiaozhi-client` in your plugin directory for local types. Enable both plugins in the same DSH profile for service injection.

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
      description: 'Convert centimeters to millimeters',
      inputSchema: {
        type: 'object',
        properties: { cm: { type: 'number', description: 'Length in centimeters' } },
        required: ['cm'],
        additionalProperties: false,
      },
    },
    ({ cm }, { signal }) => {
      signal.throwIfAborted()
      if (typeof cm !== 'number' || !Number.isFinite(cm * 10)) throw Error()
      return `${cm * 10} mm`
    },
  ), 'Register Xiaozhi unit converter')
}
```

**Try it** After enabling the example, the next `tools/list` should include device status and `example.cm_to_mm`. Ask Xiaozhi to convert 3 cm to mm using the tool. If Xiaozhi chooses to send `tools/call` with `{"cm":3}`, the result is “30 mm”. On unload, DSH runs the disposer returned through `ctx.effect` and invalidates old calls immediately. Reconnect to refresh a cached tool list.

### Limits and permissions

- **Registration** Up to 31 external tools per host. Names start with an ASCII letter and contain up to 64 letters, digits, dots, underscores or hyphens. The `self.` prefix is reserved. Duplicate names throw an error.
- **Input** A flat object with up to 16 fields. Use `string`, `number`, `integer` or `boolean` with optional `enum` constraints. Mark mandatory fields with `required`. Undeclared arguments are rejected.
- **Calls** External tools must be discovered first. Each tool can run once per turn, after the user finishes speaking and before the turn ends. Wake events and captions alone never trigger tools. Return 1–2048 characters of text within 5 seconds. Pass `signal` through asynchronous work and stop on interruption, timeout or unload.
- **Data** Xiaozhi receives tool names, descriptions, parameter definitions and successful text results. Install trusted plugins only. Each project plugin must check permissions, obtain confirmation and redact results. Unregistering cannot reverse completed actions.

[MCP types](types/mcp.d.ts) · [Tool tests](tests/mcp.test.ts)

<a id="privacy"></a>

## Language

Choose a language in DSH settings. The main controls and task status messages follow Chinese, English, Japanese, Spanish, French, German, Russian, Portuguese and Korean when provided by the host. Some advanced options fall back to English. Untranslated diagnostics retain their original wording.

Queued reports use the active language when read. The filtered excerpt stays in its original language. The speech request asks Xiaozhi to relay it in the selected language. Voice support depends on your agent. No separate translation service is called. Changing the interface language does not replace the wake model or install system voices.

## Data and privacy

- Model weights are downloaded as needed and excluded from the package. See [sources, checksums and licenses](models/NOTICE.md).
- Official wake sends the matched phrase as text by default. Official calls send speech after wake and tool results to Xiaozhi.
- Local audio processing can be combined with a cloud model. Its provider receives conversation text and necessary context.
- Device identities live under `DSH_HOME/dsh-xiaozhi-client/` or `.dsh/dsh-xiaozhi-client/` in your home directory if `DSH_HOME` is unset. Official and simulated identities are separate. Never commit device settings, activation codes, tokens or recordings.

<a id="faq"></a>

## FAQ

<details>
<summary><b>Missing buttons, dependencies or models</b></summary>

| Symptom | What to check |
| --- | --- |
| No headset button | The sidebar contains the built-in chat. The composer shortcut requires Skydive. |
| npm 404 | Use a full Git URL or local folder. There is no npm release yet. |
| `Cannot find package` or endpoint 404 | Run `npm ls --omit=dev` or `pnpm list --prod` in the source folder. For missing dependencies, [rebuild and check](#build) with the original package manager. |
| Check passes but DSH reports a version mismatch | Check the linked path and UI plugin version. Save work, end the call and reload DSH. |
| Offline model does not respond on first use | Check download progress, connectivity and cache. Weights are downloaded separately. |

</details>

<details>
<summary><b>Why can I check device status but not DSH tasks?</b></summary>

In official mode, typed drafts stay local. By default, the device reads filtered task summaries aloud when the call is idle, including background results. Self-hosted calls default to text delivery and the server may retain summaries. Task reports remembers your choice for each service. Official text delivery remains unconfirmed.

Ask Xiaozhi to call `dsh_task_report` with `all` for workspace counts, `workspace` and a number for one group, `current` for the selected chat or `unread` for the next receipt. Failed text delivery never triggers speech synthesis. Disconnecting clears the queue.

Ask “Read the current task summary” to use `summary`. If no receipt is available, the client can check up to 512 recent events in the selected conversation and return a filtered summary of the last complete turn. Earlier results are never played automatically. Expand the tool label above the reply to see its name.

</details>

<details>
<summary><b>Development and tests</b></summary>

| Action | npm | pnpm |
| --- | --- | --- |
| Type check | `npm run typecheck` | `pnpm typecheck` |
| Build | `npm run build` | `pnpm build` |
| Local checks | `npm run check` | `pnpm check` |
| Full test suite | `npm test` | `pnpm test` |

Full tests build the plugin, check endpoints and run local simulations. The build verifies speech libraries and generates `dist`. After dependency changes, update both lockfiles and verify installation and tests with each package manager.

</details>

## License

Copyright (c) 2026 geek-old-bai · [MIT](LICENSE) · [Repository](https://github.com/geek-old-bai/dsh-xiaozhi-client)

You may use, modify and redistribute the original code commercially. Retain the copyright and license notices. Third-party libraries and models have [separate terms](THIRD_PARTY_NOTICES.md). This client is independently developed.
