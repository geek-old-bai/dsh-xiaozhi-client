<p align="center"><img src="./icon.svg" width="76" height="76" alt="Xiaozhi"></p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <b>日本語</b> · <a href="README.ru.md">Русский</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a>
</p>

<h1 align="center">DSH 向け小智クライアント</h1>

<p align="center">
  <a href="https://github.com/deepseek-ai/deepseek-harness">DeepSeek Harness</a> のプラグインに小智（Xiaozhi）との音声通話を組み込み、声でツールを呼び出せるようにします。
</p>

<p align="center">
  <code>@geek-old-bai/dsh-xiaozhi-client</code> · <code>0.6.10</code> · TypeScript · <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="#install">インストール</a> · <a href="#voice">音声の組み込み</a> · <a href="#mcp">MCP ツール</a> · <a href="#privacy">プライバシー</a> · <a href="#faq">よくある質問</a>
</p>

![UI プラグインが通話操作を受け付け、プロジェクト側が MCP ツールを登録します。クライアントは小智への接続、音声処理、ツールの呼び出しを担当します。](docs/assets/client-overview.ja.svg)

> **通話ボタンはどこにありますか？** DSH のサイドバーで **小智客户端** を開き、**小智官方** で音声通話を開始できます。端末の有効化と OTA の確認は **小智设备** から行います。Skydive を追加すると同じ画面に **DSH 助手** が表示されます。インストール時にマイクや通話は起動しません。

## 主な機能

### 自分の画面から小智と通話

切断中に左上の「小智公式 → 自前サーバー」を開き、OTA アドレスだけを保存します。例は `http://127.0.0.1:8003/xiaozhi/ota/` です。WebSocket ポートは自動取得します。xiaozhi-esp32-server ではマイクを使わず文字で送信でき、読み上げ時は要約がサーバーの履歴に残ります。公式モードの文字入力は下書きです。

端末の有効化、発信、呼びかけ、通話終了を画面のボタンに割り当てられます。音声を有効にしたら「你好小智」と呼びかけてください。返答の途中でも話しかけられます。公式 OTA、WebSocket 接続、Opus 音声の送受信をクライアントが処理し、一時的な切断時には再接続を試みます。

### 小智から独自のツールを呼び出す

> **利用者**　換算ツールで 3 センチをミリに直して。<br>
> **サンプルプラグイン**　`{"cm":3}` を受け取り、「30 mm」を返します。

`self.get_device_status` は接続状態と音声形式を、`dsh_task_report` は現在の DSH 会話の状態を返します。

### 端末で音声を検出し、モデルを選択

初期設定では中国語のウェイクワードを **Sherpa-ONNX**、発話区間を **Silero VAD** で検出し、**WebRTC AEC3** でエコーを抑えます。声紋照合、ストリーミング認識、Kokoro による読み上げも利用できます。チャットには DSH の既定モデルまたは呼び出し側が選んだモデルを使用できます。

音声モデルは必要に応じてダウンロードします。ウェイクワードは端末で検出します。公式サービスとの通話にはネット接続が必要で、音声は小智に送信されます。[モデルの入手先](models/NOTICE.md) · [送信データ](#privacy)

<a id="install"></a>

> **ソースからインストール**　Git には `dist/` を含めません。ルートで[依存関係をインストール](#build)すると `prepare` が自動で生成します。動作確認後、[ローカルフォルダーを DSH に追加](#local)します。

**バックグラウンド通話**　デスクトップ版では既定で有効です。通話中にアプリや macOS の操作スペースを切り替えたり、DSH を最小化したりしてもマイクは有効です。画面ロック時とスリープ時はマイクがオフになり、セッションの状態を確認できない間は入力が一時停止します。音声設定で無効にできます。

## インストール

**npm では未公開です。** Git、ソース ZIP、ローカルフォルダーから導入してください。パッケージ名は `@geek-old-bai/dsh-xiaozhi-client`、ホスト側の ID は `geek-old-bai-xiaozhi-client` です。旧版と同じ `xiaozhiClient` サービスを提供するため、同じプロファイルではどちらか一方だけを有効にしてください。

| 目的 | 手順 |
| --- | --- |
| デスクトップ版で試す | [展開](#zip) → [ビルドと確認](#build) → [フォルダーを追加](#local) |
| Web 版で使う | [ビルドと確認](#build) → [CLI で導入](#cli) |
| デスクトップ版に Git から直接導入 | [Git URL を貼り付け](#git-url) |
| 開発・更新 | [クローン](#clone) → [ビルドと確認](#build) |

デスクトップ版は `desktop`、Web 版は `web` プロファイルを使います。同名のプラグインは各プロファイルで 1 つだけ有効にしてください。カスタム版をお使いの場合は別のプロファイルで UI プラグインと 0.6.10 の互換性を確認してください。コマンド例は Windows PowerShell 用です。

<a id="zip"></a>

### 1. ソースを準備

ZIP を展開し、`package.json`、`cordis.patch.yml`、`src` があるフォルダーに移動します。ソースが手元にあれば次へ進みます。GitHub の **Code → Download ZIP** からも取得できます。

<a id="build"></a>

### 2. ビルドと動作確認

Node.js 24 以降を用意し、プラグインのルートで PowerShell を開きます。npm と pnpm のどちらかを選び、切り替える場合は新しく展開したソースを使ってください。

**npm（既定）**

```powershell
npm ci
npm run check
(Get-Location).Path
```

<details>
<summary><b>pnpm（12.4.1 で確認済み）</b></summary>

```powershell
pnpm install --frozen-lockfile
pnpm check
(Get-Location).Path
```

</details>

次の表示が出ればビルドと 4 つのローカル API の確認は成功です。最後のコマンドで表示されるパスはデスクトップ版で使います。

```text
PASS @geek-old-bai/dsh-xiaozhi-client 0.6.10 · 4/4 本地接口通过
```

確認は別プロセスで実行され、マイクの起動、モデルの取得、小智への接続は行いません。起動中の DSH で確認する方法は[音声の組み込み](#voice)をご覧ください。

<a id="local"></a>

### 3. DSH に追加

**デスクトップ版**　**プラグイン → プラグインを追加 → サードパーティ製プラグインをインストール** を開きます。手順 2 のフォルダーを選ぶかパスを貼り付け、直下に `package.json`、`cordis.patch.yml`、`dist/` があることを確認します。導入後に `@geek-old-bai/dsh-xiaozhi-client` が有効か確認してください。DSH がリンクするため、フォルダーは移動しないでください。

<a id="cli"></a>

**Web 版**　同じフォルダーで `dsh` が使えることを確認し、`web` プロファイルに追加します。

```powershell
dsh --version
$pluginPath = (Get-Location).Path
dsh plugin --profile web add "$pluginPath"
dsh plugin --profile web list '@geek-old-bai/dsh-xiaozhi-client'
dsh web --dump-config | Select-String -SimpleMatch '@geek-old-bai/dsh-xiaozhi-client'
```

一覧と設定にプラグイン名が表示されたら `dsh web` を実行します。起動済みなら作業を保存して再起動してください。PowerShell が `dsh.ps1` をブロックした場合は `dsh.cmd` を使えます。これらのコマンドは Web 版専用です。デスクトップ版の設定はアプリが管理します。

### Git から導入

<a id="git-url"></a>

> **Git からの直接導入には Git 依存のビルドが必要です。** `prepare` がスキップされた場合や `dist/index.js` がない場合は、[クローン](#clone)して依存関係をインストールします。スクリプトが無効な場合は確認前に `npm run build` または `pnpm build` を実行してください。
>
> `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED` / `EALLOWSCRIPTS` — 次のエラーが出た場合は、上記の手順でソースからインストールしてください。

macOS で `ERR_PNPM_UNEXPECTED_STORE`（`v10` → `v11`）が出たら、⌘Q で DSH を終了します。ソースのルートで `bash scripts/repair-desktop-store.command` を実行し、再度インストールしてください。既存の依存関係をバックアップし、同梱の pnpm と既存のロックファイルを使います。

<details>
<summary><b>Git URL からデスクトップ版または Web 版に導入</b></summary>

1. DSH で **プラグイン → プラグインを追加 → サードパーティ製プラグインをインストール** を開きます。
2. Git URL を省略せず貼り付けます。

   ```text
   https://github.com/geek-old-bai/dsh-xiaozhi-client.git
   ```

3. 入手元が `geek-old-bai/dsh-xiaozhi-client` であることを確認して導入します。
4. プラグイン一覧で `@geek-old-bai/dsh-xiaozhi-client` が有効か確認します。

Git の明示が必要なら `git+https://github.com/geek-old-bai/dsh-xiaozhi-client.git` を使います。`Repository not found` の場合は公開状況やアクセス権を確認してください。

**Web 版**　フォルダーの追加を次のコマンドに置き換え、[確認と起動](#cli)に進みます。

```powershell
dsh plugin --profile web add github:geek-old-bai/dsh-xiaozhi-client
```

</details>

<a id="clone"></a>

<details>
<summary><b>クローンと更新</b></summary>

保存先で実行します。

```powershell
git clone https://github.com/geek-old-bai/dsh-xiaozhi-client.git
Set-Location .\dsh-xiaozhi-client
```

[ビルドと確認](#build)の後、[DSH に追加](#local)します。更新時は通話を終了し、リポジトリ内で `git pull --ff-only` を実行して、前回と同じパッケージマネージャーでビルドと確認を繰り返します。

</details>

<a id="voice"></a>

## 音声の組み込み

**UI プラグインのフロントエンドのエントリーポイント**で `inject: ['xiaozhiClient']` を宣言し、`ctx.xiaozhiClient` からサービスを取得します。有効化、発信、通話終了は利用者の操作に割り当てます。

| 利用者の操作 | UI プラグインの処理 |
| --- | --- |
| 音声パネルを開く | `client.checkVoiceRoutes(signal)` でホストへの接続を確認します。 |
| 初回の端末登録 | `client.ota.check(signal)` を実行し、有効化が必要な場合だけコード取得ボタンを表示します。 |
| 発信 | `client.callCurrent(events)` が返す `call` を保存し、`await call.start()` を実行します。 |
| 状態と字幕を確認 | `events.state` で通話状態を更新し、`events.caption` で双方の発言を表示します。 |
| 手動で起動・割り込み・終了 | それぞれ `call.wakeNow()`、`call.interrupt()`、`call.close()` を呼びます。 |

<details>
<summary><b>現在の DSH ウィンドウで音声サービスを確認</b></summary>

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

UI の読み込み後に `const result = await checkClient(ctx)` を実行し、`result.message` を表示します。`result.ok` が `false` の場合は問題を解決してから発信を有効にします。

</details>

<details>
<summary><b>端末の確認と有効化</b></summary>

`ctx.xiaozhiClient` を取得したら次の順で操作します。通信を伴う処理は利用者の操作で開始します。

| 操作 | 呼び出し | 結果 |
| --- | --- | --- |
| 前回の確認 | `client.ota.last(signal)` | ローカル記録を読み取ります。`null` は記録なしです。 |
| 公式端末を確認 | `client.ota.check(signal)` | OTA に問い合わせます。`activation-required` ならコード取得ボタンを表示します。 |
| コード取得 | `client.ota.activation('get-activation-code', signal)` | `state === 'code'` の場合に限り 6 桁のコードを一時表示します。[小智の管理画面](https://xiaozhi.me/console/)に入力します。 |
| 登録確認 | `client.ota.activation('check-device-binding', signal)` | `bound` は登録済み、`pending` は待機中です。 |

`client` は `ctx.xiaozhiClient` を指します。操作ごとに `AbortController` を作って `signal` を渡し、パネルを閉じる際に `abort()` を呼びます。コードをログに残さないでください。[有効化の仕様](src/activation-contract.ts)

</details>

<details>
<summary><b>端末のウェイク状態を監視</b></summary>

UI プラグインの `apply(ctx)` で監視を登録します。購読だけではマイクは起動せず、終了時に購読が解除されます。

```ts
const controller = new AbortController()
ctx.effect(() => () => controller.abort(), '小智の状態監視を解除')
ctx.xiaozhiClient.observe((state) => {
  console.log(state.active ? state.wake : 'マイクはオフです')
}, controller.signal)
```

</details>

[通話イベントと操作](src/device/live-call.ts) · [フロントエンド](src/service.ts) · [音声設定](src/audio/settings.ts)

<a id="mcp"></a>

## MCP ツールを登録

公式通話では、ホストが登録済みのツールを小智に公開します。ローカルのループバック接続では MCP は無効です。以下は単位換算ツールの登録・解除の例です。

**外部 DSH プラグインのホスト側エントリーポイント**に記述します。両プロジェクトが同じ親フォルダーにある場合、開発中のプラグインで `npm install -D ../dsh-xiaozhi-client` または `pnpm add -D ../dsh-xiaozhi-client` を実行し、型を参照します。同じ DSH プロファイルで両方を有効にするとサービスが注入されます。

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
      description: 'センチメートルをミリメートルに換算',
      inputSchema: {
        type: 'object',
        properties: { cm: { type: 'number', description: 'センチメートル単位の長さ' } },
        required: ['cm'],
        additionalProperties: false,
      },
    },
    ({ cm }, { signal }) => {
      signal.throwIfAborted()
      if (typeof cm !== 'number' || !Number.isFinite(cm * 10)) throw Error()
      return `${cm * 10} mm`
    },
  ), '小智の単位換算ツールを登録')
}
```

**確認手順**　有効化後の `tools/list` に端末状態と `example.cm_to_mm` が表示されます。通話で「換算ツールで 3 センチをミリに直して」と頼みます。小智が `tools/call` を選び `{"cm":3}` を渡すと「30 mm」が返ります。プラグインを外すと DSH が `ctx.effect` の解除関数を実行し、以前の呼び出しは直ちに無効になります。一覧がキャッシュされている場合は再接続してください。

### 制限と権限

- **登録**　ホストあたり外部ツールは 31 個までです。名前は英字で始め、英数字、ピリオド、アンダースコア、ハイフンで 64 文字以内にします。`self.` は予約済みで、重複登録はエラーになります。
- **引数**　最大 16 項目の平坦なオブジェクトです。`string`、`number`、`integer`、`boolean` と任意の `enum` 制約に対応します。必須項目は `required` で指定し、未定義の引数は拒否されます。
- **呼び出し**　検出済みの各ツールを発話後からターン終了までに 1 回呼び出せます。呼びかけや字幕だけでは実行されません。5 秒以内に 1〜2048 文字で返答してください。非同期処理にも `signal` を渡し、中断、タイムアウト、登録解除の際に停止します。
- **データ**　ツール名、説明、引数定義、成功時のテキストが小智に送られます。信頼できるプラグインだけを導入してください。各プラグインが権限の確認、利用者の同意取得、機密情報の除去を担当します。登録解除では実行済みの操作を取り消せません。

[MCP の型](types/mcp.d.ts) · [呼び出しテスト](tests/mcp.test.ts)

<a id="privacy"></a>

## データとプライバシー

- モデルの重みは同梱されず、必要に応じて取得します。[配布元・チェックサム・ライセンス](models/NOTICE.md)
- 公式ウェイクでは既定で一致したフレーズをテキストで送ります。起動後の通話音声とツールの結果は小智に送信されます。
- ローカル音声処理とクラウドモデルを併用すると、会話文と必要な文脈が提供元に渡ります。
- 端末情報は `DSH_HOME/dsh-xiaozhi-client/`、`DSH_HOME` 未設定時はホームの `.dsh/dsh-xiaozhi-client/` に保存されます。公式端末と模擬端末は別管理です。端末設定、コード、トークン、録音をコミットしないでください。

<a id="faq"></a>

## よくある質問

<details>
<summary><b>ボタンがない、依存関係が足りない、モデルが応答しない</b></summary>

| 症状 | 対処 |
| --- | --- |
| 通話ボタンがない | サイドバーから通話できます。入力欄の横のボタンには Skydive が必要です。 |
| npm 404 | npm 未公開のため、完全な Git URL またはローカルフォルダーを使います。 |
| `Cannot find package` または API が 404 | ソースのルートで `npm ls --omit=dev` または `pnpm list --prod` を実行します。不足があれば同じパッケージマネージャーで[再ビルドと確認](#build)を行います。 |
| 確認成功後もバージョンが不一致 | リンク先と UI プラグインのバージョンを確認し、作業を保存して通話を終了後、DSH を再読み込みします。 |
| 初回にモデルが応答しない | 別途取得するモデルのダウンロード状況、通信、キャッシュを確認します。 |

</details>

<details>
<summary><b>端末の状態は確認できるのに DSH のタスクが分からないのはなぜですか？</b></summary>

公式モードの下書きは端末内に残ります。公式通話では既定で、会話が途切れたときにバックグラウンドのタスクを含む要約を端末で読み上げます。自前サーバーには既定でテキストを送信し、履歴に残る場合があります。「タスクの報告」でサービスごとに設定を保存できます。公式のテキスト受信は未確認です。

小智に `dsh_task_report` を依頼します。`all` で全ワークスペース、`workspace` と番号で個別、`current` で現在の会話、`unread` で次の未読を取得します。通話終了時に消去します。

「現在のタスクの要約を読んで」と頼むと、`summary` で要約を取得できます。結果が手元にない場合は、選択中の会話の直近 512 件までのイベントを確認し、最後のターンが完了していれば機密情報を除いた要約を返します。過去の結果は自動で読み上げません。回答の上にあるラベルを開くとツール名を確認できます。

フローティングロボットをクリックすると通話が始まります。通話設定で表示の切り替えと待機時間（既定は 240 秒）の変更ができます。全タスクの終了後に計時を再開します。自動報告が有効な場合、待機時間切れや回線切断の後のみ、新しい結果が届くと再接続してマイクがオンになります。手動で通話を終了した場合は再接続しません。再接続は設定で無効にできます。最新の要約は `latest` で確認できます。

拡張機能は `ui.controlVisibility?.({ sidebar: false, floating: false })` で通話を続けたままサイドバーのアイコンとロボットを非表示にできます。戻り値の `dispose()` で元の表示設定に戻ります。

</details>

<details>
<summary><b>開発とテスト</b></summary>

| 操作 | npm | pnpm |
| --- | --- | --- |
| 型チェック | `npm run typecheck` | `pnpm typecheck` |
| ビルド | `npm run build` | `pnpm build` |
| ローカル確認 | `npm run check` | `pnpm check` |
| 全テスト | `npm test` | `pnpm test` |

全テストではビルド、API の確認、ローカルでの模擬テストを順に実行します。ビルド時に音声ライブラリを検証し `dist` を生成します。依存関係の変更時は両方のロックファイルを更新し、それぞれで導入とテストを確認してください。

</details>

## ライセンス

Copyright (c) 2026 geek-old-bai · [MIT](LICENSE) · [リポジトリ](https://github.com/geek-old-bai/dsh-xiaozhi-client)

独自コードは著作権表示とライセンス表示を残すことで商用利用、変更、再配布ができます。外部ライブラリとモデルには[個別の条件](THIRD_PARTY_NOTICES.md)が適用されます。独立開発のクライアントです。
