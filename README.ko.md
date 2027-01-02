<p align="center"><img src="./icon.svg" width="76" height="76" alt="Xiaozhi"></p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.ru.md">Русский</a> · <b>한국어</b> · <a href="README.es.md">Español</a>
</p>

<h1 align="center">DSH용 샤오즈 클라이언트</h1>

<p align="center">
  <a href="https://github.com/deepseek-ai/deepseek-harness">DeepSeek Harness</a> 플러그인에 샤오즈(Xiaozhi) 음성 통화를 추가하고 사용자가 말로 도구를 호출할 수 있게 합니다.
</p>

<p align="center">
  <code>@geek-old-bai/dsh-xiaozhi-client</code> · <code>0.6.12</code> · TypeScript · <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="#install">설치</a> · <a href="#voice">음성 연동</a> · <a href="#mcp">MCP 도구 등록</a> · <a href="#privacy">개인정보</a> · <a href="#faq">자주 묻는 질문</a>
</p>

![UI 플러그인은 통화를 제어하고 프로젝트 플러그인은 MCP 도구를 등록합니다. 클라이언트는 샤오즈 연결, 음성 처리, 도구 호출을 담당합니다.](docs/assets/client-overview.ko.svg)

> **통화 버튼은 어디에 있나요?** DSH 사이드바에서 **小智客户端** 을 열고 **小智官方** 에서 음성 통화를 시작하세요. **小智设备** 에서 기기 활성화와 OTA 확인을 할 수 있습니다. Skydive를 설치하면 같은 화면에 **DSH 助手** 가 추가됩니다. 설치만으로 통화나 마이크가 켜지지 않습니다.

## 주요 기능

### 내 화면에서 샤오즈와 통화하기

연결을 끊고 왼쪽 위에서 **자체 서버**를 선택하세요. OTA 주소만 입력하고 저장하세요. 예시는 `http://127.0.0.1:8003/xiaozhi/ota/`입니다. WebSocket 포트는 자동 설정됩니다. xiaozhi-esp32-server에서 마이크 없이 메시지를 보낼 수 있습니다. 읽기를 켜면 요약이 서버 기록에 남습니다. 공식 모드에서는 텍스트가 초안으로만 남습니다.

기기 활성화, 전화 걸기, 깨우기, 통화 종료를 원하는 버튼에 연결하세요. 음성을 켠 후 “你好小智”라고 부르세요. 답변 도중에도 끼어들 수 있습니다. 클라이언트가 공식 OTA 요청과 WebSocket 연결, Opus 오디오 전송을 처리합니다. 연결이 잠시 끊어지면 복구를 시도합니다.

### 샤오즈로 직접 만든 도구 호출하기

> **사용자**　변환 도구로 3센티미터를 밀리미터로 바꿔 줘.<br>
> **예제 플러그인**　`{"cm":3}`을 받아 “30 mm”를 반환합니다.

`self.get_device_status` 는 연결 상태와 오디오 형식을, `dsh_task_report` 는 현재 DSH 대화의 상태를 알려 줍니다.

### 기기에서 음성을 감지하고 모델 선택하기

기본으로 **Sherpa-ONNX**가 중국어 호출어를 감지하고 **Silero VAD**가 음성 구간을 찾으며 **WebRTC AEC3**가 반향을 줄입니다. 화자 검증, 스트리밍 인식, Kokoro 음성 합성도 선택할 수 있습니다. 채팅에는 DSH 기본 모델이나 호출 측이 지정한 모델을 사용합니다.

음성 모델은 필요할 때 내려받습니다. 호출어는 기기에서 감지하지만 공식 통화는 인터넷 연결이 필요하며 음성이 샤오즈로 전송됩니다. [모델 출처와 다운로드](models/NOTICE.md) · [전송 데이터](#privacy)

<a id="install"></a>

> **소스에서 설치** — Git에는 `dist/`가 포함되지 않습니다. 루트에서 [의존성을 설치](#build)하면 `prepare`가 자동으로 생성합니다. 검사 후 [로컬 폴더를 DSH에 추가](#local)하세요.

**백그라운드 통화**는 데스크톱에서 기본으로 켜져 있습니다. 통화 중 앱이나 macOS 데스크탑을 전환하거나 DSH를 최소화해도 마이크가 켜져 있습니다. 화면을 잠그거나 잠자기 모드로 전환하면 마이크가 꺼지며 세션을 확인할 수 없는 동안에는 입력이 일시 중지됩니다. 음성 설정에서 이 기능을 끌 수 있습니다.

## 플러그인 설치

**아직 npm에 게시되지 않았습니다.** Git, 소스 ZIP 또는 로컬 폴더에서 설치하세요. 패키지 이름은 `@geek-old-bai/dsh-xiaozhi-client`이고 호스트 플러그인 ID는 `geek-old-bai-xiaozhi-client`입니다. 이전 버전과 같은 `xiaozhiClient` 서비스를 제공하므로 프로필마다 하나만 켜세요.

| 목적 | 순서 |
| --- | --- |
| DSH 데스크톱에서 사용 | [압축 해제](#zip) → [빌드와 점검](#build) → [폴더 추가](#local) |
| DSH 웹에서 사용 | [빌드와 점검](#build) → [CLI로 설치](#cli) |
| 데스크톱에 Git으로 바로 설치 | [Git 주소 붙여넣기](#git-url) |
| 개발 및 업데이트 | [복제](#clone) → [빌드와 점검](#build) |

데스크톱과 웹은 각각 `desktop`과 `web` 프로필을 사용합니다. 프로필마다 같은 이름의 클라이언트는 하나만 켜세요. 맞춤 버전이 있다면 별도 프로필에서 UI 플러그인이 0.6.12과 호환되는지 확인하세요. 아래 명령은 Windows PowerShell용입니다.

<a id="zip"></a>

### 1. 소스 준비

ZIP을 풀고 `package.json`, `cordis.patch.yml`, `src`가 함께 있는 폴더를 엽니다. 이미 소스가 있으면 바로 빌드하세요. GitHub의 **Code → Download ZIP**도 사용할 수 있습니다.

<a id="build"></a>

### 2. 빌드와 점검

Node.js 24 이상을 준비하고 플러그인 루트에서 PowerShell을 엽니다. npm과 pnpm 중 하나를 선택하세요. 패키지 관리자를 바꿀 때는 새로 푼 소스 폴더를 사용하세요.

**npm 사용(기본)**

```powershell
npm ci
npm run check
(Get-Location).Path
```

<details>
<summary><b>pnpm 사용(12.4.1에서 검증)</b></summary>

```powershell
pnpm install --frozen-lockfile
pnpm check
(Get-Location).Path
```

</details>

아래와 같이 표시되면 빌드와 로컬 API 네 개의 점검이 끝난 것입니다. 마지막 명령이 출력하는 경로는 데스크톱 설치에 사용합니다.

```text
PASS @geek-old-bai/dsh-xiaozhi-client 0.6.12 · 4/4 本地接口通过
```

점검은 별도 프로세스에서 진행하며 마이크 사용, 모델 다운로드, 샤오즈 연결이 필요 없습니다. 실행 중인 DSH 창에서 확인하는 방법은 [음성 연동](#voice)을 참고하세요.

<a id="local"></a>

### 3. DSH에 추가

**데스크톱**　**플러그인 → 플러그인 추가 → 타사 플러그인 설치**를 엽니다. 2단계에서 출력한 폴더를 선택하거나 경로를 붙여 넣습니다. 바로 아래에 `package.json`, `cordis.patch.yml`, `dist/`가 있는지 확인한 뒤 설치하고 `@geek-old-bai/dsh-xiaozhi-client`를 활성화합니다. DSH가 폴더를 연결하므로 그대로 두세요.

<a id="cli"></a>

**웹**　같은 폴더에서 `dsh` 명령을 확인하고 `web` 프로필에 추가합니다.

```powershell
dsh --version
$pluginPath = (Get-Location).Path
dsh plugin --profile web add "$pluginPath"
dsh plugin --profile web list '@geek-old-bai/dsh-xiaozhi-client'
dsh web --dump-config | Select-String -SimpleMatch '@geek-old-bai/dsh-xiaozhi-client'
```

목록과 설정에 플러그인 이름이 보이면 `dsh web`을 실행하세요. 이미 실행 중이라면 작업을 저장하고 웹 프로세스를 다시 시작하세요. PowerShell이 `dsh.ps1`을 차단하면 `dsh.cmd`를 사용하세요. 이 명령은 웹에만 적용되며 데스크톱 프로필은 앱이 관리합니다.

### Git으로 설치

<a id="git-url"></a>

> **Git 직접 설치는 Git 의존성 빌드를 지원해야 합니다.** `prepare`를 건너뛰거나 `dist/index.js`가 없으면 [저장소를 복제](#clone)하고 의존성을 설치하세요. 설치 스크립트가 비활성화된 경우 검사 전에 `npm run build` 또는 `pnpm build`를 실행하세요.
>
> `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED` / `EALLOWSCRIPTS` — 다음 오류가 발생하면 위의 소스 설치 절차를 따르세요.

macOS에서 `ERR_PNPM_UNEXPECTED_STORE` (`v10` → `v11`)가 표시되면 ⌘Q로 DSH를 종료하세요. 소스 루트에서 `bash scripts/repair-desktop-store.command`를 실행한 뒤 설치를 다시 시도하세요. 기존 의존성을 백업하고 내장 pnpm과 기존 잠금 파일을 사용합니다.

<details>
<summary><b>Git 주소로 데스크톱이나 웹에 설치하기</b></summary>

1. DSH에서 **플러그인 → 플러그인 추가 → 타사 플러그인 설치**를 엽니다.
2. 전체 Git 주소를 붙여 넣습니다.

   ```text
   https://github.com/geek-old-bai/dsh-xiaozhi-client.git
   ```

3. 출처가 `geek-old-bai/dsh-xiaozhi-client`인지 확인하고 설치합니다.
4. 플러그인 목록에서 `@geek-old-bai/dsh-xiaozhi-client`가 활성 상태인지 확인합니다.

Git 형식을 명시해야 한다면 `git+https://github.com/geek-old-bai/dsh-xiaozhi-client.git`을 사용하세요. `Repository not found`가 나오면 저장소 공개 여부와 권한을 확인하세요.

**웹**　폴더 추가 대신 아래 명령을 사용한 뒤 [확인하고 실행](#cli)하세요.

```powershell
dsh plugin --profile web add github:geek-old-bai/dsh-xiaozhi-client
```

</details>

<a id="clone"></a>

<details>
<summary><b>저장소 복제와 소스 업데이트</b></summary>

플러그인을 보관할 폴더에서 실행하세요.

```powershell
git clone https://github.com/geek-old-bai/dsh-xiaozhi-client.git
Set-Location .\dsh-xiaozhi-client
```

[빌드와 점검](#build) 후 [DSH에 추가](#local)하세요. 업데이트할 때는 통화를 종료하고 저장소에서 `git pull --ff-only`를 실행한 뒤 같은 패키지 관리자로 다시 빌드하고 점검하세요.

</details>

<a id="voice"></a>

## 음성 연동

**UI 플러그인의 프런트엔드 진입점**에서 `inject: ['xiaozhiClient']`를 선언하고 `ctx.xiaozhiClient`로 서비스에 접근합니다. 활성화와 통화 시작 및 종료를 사용자 동작에 연결하세요.

| 사용자 동작 | UI 플러그인 처리 |
| --- | --- |
| 음성 패널 열기 | `client.checkVoiceRoutes(signal)`로 현재 창과 호스트의 연결을 확인합니다. |
| 처음 연결 | `client.ota.check(signal)`을 호출하고 활성화가 필요한 경우에만 코드 요청 버튼을 표시합니다. |
| 전화 걸기 | `client.callCurrent(events)`가 반환한 `call`을 저장하고 `await call.start()`를 실행합니다. |
| 상태 및 자막 확인 | `events.state`로 상태를 갱신하고 `events.caption`으로 양쪽 발화를 표시합니다. |
| 수동 깨우기, 끼어들기, 종료 | 각각 `call.wakeNow()`, `call.interrupt()`, `call.close()`를 호출합니다. |

<details>
<summary><b>현재 DSH 창에서 음성 서비스 확인</b></summary>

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

UI 로드 후 `const result = await checkClient(ctx)`를 실행하고 `result.message`를 표시합니다. `result.ok`가 `false`이면 먼저 문제를 해결한 뒤 통화를 활성화합니다.

</details>

<details>
<summary><b>기기 확인 및 활성화</b></summary>

`ctx.xiaozhiClient`를 얻은 뒤 아래 순서로 진행합니다. 네트워크 요청은 사용자가 직접 시작하도록 하세요.

| 동작 | 메서드 | 결과 |
| --- | --- | --- |
| 마지막 점검 | `client.ota.last(signal)` | 로컬 기록을 읽습니다. `null`이면 기록이 없습니다. |
| 공식 기기 확인 | `client.ota.check(signal)` | OTA에 조회합니다. `activation-required`이면 코드 요청 버튼을 표시합니다. |
| 코드 요청 | `client.ota.activation('get-activation-code', signal)` | `state === 'code'`일 때만 여섯 자리 코드를 잠시 표시합니다. [샤오즈 콘솔](https://xiaozhi.me/console/)에 입력하세요. |
| 연결 확인 | `client.ota.activation('check-device-binding', signal)` | `bound`는 연결 완료, `pending`은 대기 중입니다. |

`client`는 `ctx.xiaozhiClient`입니다. 작업마다 `AbortController`를 만들고 `signal`을 전달하세요. 패널을 닫을 때 `abort()`를 호출합니다. 코드가 로그에 남지 않게 하세요. [활성화 규격](src/activation-contract.ts)

</details>

<details>
<summary><b>기기 깨우기 상태 관찰</b></summary>

UI 플러그인의 `apply(ctx)`에서 관찰자를 등록합니다. 구독만으로 마이크가 켜지지 않으며 플러그인을 내리면 구독이 해제됩니다.

```ts
const controller = new AbortController()
ctx.effect(() => () => controller.abort(), '샤오즈 상태 구독 해제')
ctx.xiaozhiClient.observe((state) => {
  console.log(state.active ? state.wake : '마이크 꺼짐')
}, controller.signal)
```

</details>

[통화 이벤트와 제어](src/device/live-call.ts) · [프런트엔드 서비스](src/service.ts) · [음성 설정](src/audio/settings.ts)

<a id="mcp"></a>

## MCP 도구 등록

공식 통화 중 호스트가 등록된 도구를 샤오즈에 제공합니다. 로컬 루프백 시뮬레이션에서는 MCP를 끕니다. 다음은 단위 변환 도구를 등록하고 해제하는 예입니다.

**타사 DSH 플러그인의 호스트 진입점**에 코드를 넣으세요. 두 프로젝트가 같은 상위 폴더에 있을 때 플러그인 폴더에서 `npm install -D ../dsh-xiaozhi-client` 또는 `pnpm add -D ../dsh-xiaozhi-client`로 타입을 설치합니다. 두 플러그인을 같은 DSH 프로필에서 켜면 서비스가 주입됩니다.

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
      description: '센티미터를 밀리미터로 변환',
      inputSchema: {
        type: 'object',
        properties: { cm: { type: 'number', description: '센티미터 단위 길이' } },
        required: ['cm'],
        additionalProperties: false,
      },
    },
    ({ cm }, { signal }) => {
      signal.throwIfAborted()
      if (typeof cm !== 'number' || !Number.isFinite(cm * 10)) throw Error()
      return `${cm * 10} mm`
    },
  ), '샤오즈 단위 변환 도구 등록')
}
```

**확인 방법**　예제를 켠 뒤 `tools/list`에 기기 상태와 `example.cm_to_mm`이 표시되는지 확인하세요. 통화 중 변환 도구로 3센티미터를 밀리미터로 바꿔 달라고 요청합니다. 샤오즈가 `tools/call`을 선택해 `{"cm":3}`을 보내면 “30 mm”를 반환합니다. 플러그인을 내리면 DSH가 `ctx.effect`의 해제 함수를 실행해 기존 호출을 즉시 무효화합니다. 도구 목록이 캐시되어 있다면 다시 연결하세요.

### 제약과 권한

- **등록** 호스트당 외부 도구는 최대 31개입니다. 이름은 영문자로 시작하고 영문자, 숫자, 점, 밑줄, 하이픈을 포함해 최대 64자입니다. `self.`는 예약된 접두사이며 중복 등록은 오류를 일으킵니다.
- **인수** 중첩 없는 객체에 최대 16개 필드를 지원합니다. `string`, `number`, `integer`, `boolean`에 `enum` 제약을 줄 수 있습니다. 필수 항목은 `required`로 표시하고 선언하지 않은 인수는 거부합니다.
- **호출** 먼저 도구 목록에 표시된 도구만 사용자가 발화를 마친 후 해당 턴이 끝나기 전까지 각각 한 번 호출할 수 있습니다. 호출어나 자막만으로 실행되지 않습니다. 5초 안에 1~2048자의 텍스트를 반환하세요. 비동기 작업에 `signal`을 전달하고 중단, 시간 초과, 등록 해제 시 멈추세요.
- **데이터** 도구 이름, 설명, 매개변수 정의, 성공 시 반환한 텍스트가 샤오즈로 전송됩니다. 신뢰하는 플러그인만 설치하세요. 각 플러그인이 권한 확인, 사용자 동의, 결과의 민감 정보 제거를 담당합니다. 등록 해제로 완료된 동작을 되돌릴 수 없습니다.

[MCP 타입](types/mcp.d.ts) · [도구 테스트](tests/mcp.test.ts)

<a id="privacy"></a>

## 데이터와 개인정보

- 모델 가중치는 패키지에 포함되지 않으며 필요할 때 받습니다. [출처, 체크섬, 라이선스](models/NOTICE.md)
- 공식 깨우기는 기본적으로 일치한 호출어를 텍스트로 전송합니다. 이후 통화 음성과 도구 결과는 샤오즈로 전송됩니다.
- 로컬 음성 처리와 클라우드 모델을 함께 쓰면 제공업체에 대화 텍스트와 필요한 문맥이 전달됩니다.
- 기기 정보는 `DSH_HOME/dsh-xiaozhi-client/`에 저장됩니다. `DSH_HOME`이 없으면 홈 디렉터리의 `.dsh/dsh-xiaozhi-client/`를 씁니다. 공식 기기와 모의 기기를 따로 저장합니다. 설정, 활성화 코드, 토큰, 녹음을 커밋하지 마세요.

<a id="faq"></a>

## 자주 묻는 질문

<details>
<summary><b>버튼이 없거나 의존성이 누락되거나 모델이 응답하지 않을 때</b></summary>

| 증상 | 해결 방법 |
| --- | --- |
| 헤드셋 버튼 없음 | 사이드바에서 대화할 수 있습니다. 입력창 옆 버튼은 Skydive가 제공합니다. |
| npm 404 | 아직 npm에 게시되지 않았으므로 전체 Git 주소나 로컬 폴더를 사용하세요. |
| `Cannot find package` 또는 API 404 | 소스 폴더에서 `npm ls --omit=dev` 또는 `pnpm list --prod`로 확인하고 누락 시 같은 패키지 관리자로 [다시 빌드하고 점검](#build)하세요. |
| 점검 성공 후에도 버전 불일치 | 연결된 폴더와 UI 플러그인 버전을 확인하고 작업을 저장한 뒤 통화를 종료하고 DSH를 다시 로드하세요. |
| 처음에 로컬 모델이 응답하지 않음 | 모델 가중치 다운로드 상태, 네트워크, 캐시를 확인하세요. |

</details>

<details>
<summary><b>기기 상태는 보이는데 DSH 작업은 왜 조회할 수 없나요?</b></summary>

공식 모드에서는 초안을 기기에 보관합니다. 기본적으로 통화가 조용할 때 백그라운드 작업을 포함한 요약을 기기에서 읽습니다. 자체 서버에는 기본적으로 요약을 문자로 보내며 서버에 기록될 수 있습니다. 작업 보고에서 서비스별로 설정을 저장합니다. 공식 서비스의 문자 수신은 확인되지 않았습니다.

`dsh_task_report`에서 `all`은 전체 작업 공간, `workspace`와 번호는 개별 공간, `current`는 현재 대화, `unread`는 다음 미확인 보고입니다. 통화가 끝나면 대기열이 지워집니다.

“현재 작업 요약을 읽어 줘”라고 말하면 `summary`로 조회할 수 있습니다. 수신한 결과가 없으면 선택한 대화의 최근 이벤트를 최대 512개까지 확인하고 마지막 대화가 완료된 경우 민감한 정보를 걸러 낸 요약을 반환합니다. 이전 결과는 자동으로 읽지 않습니다. 답변 위의 도구 표시를 펼치면 도구 이름을 볼 수 있습니다.

플로팅 로봇을 누르면 통화가 시작됩니다. 통화 설정에서 로봇을 숨기거나 기본 대기 시간 240초를 변경할 수 있습니다. 모든 작업이 끝나면 타이머가 다시 시작됩니다. 자동 보고가 켜져 있으면 대기 시간 초과나 연결 끊김 후 새 보고가 도착할 때 통화와 마이크가 켜집니다. 직접 끊으면 다시 연결하지 않습니다. 설정에서 재연결을 끌 수 있습니다. 최신 요약은 `latest`로 확인하세요.

확장 프로그램은 `ui.controlVisibility?.({ sidebar: false, floating: false })`로 통화를 유지하면서 사이드바 아이콘과 로봇을 숨길 수 있습니다. 반환된 객체의 `dispose()`를 호출하면 원래 설정으로 돌아갑니다.

</details>

<details>
<summary><b>개발과 테스트</b></summary>

| 작업 | npm | pnpm |
| --- | --- | --- |
| 타입 검사 | `npm run typecheck` | `pnpm typecheck` |
| 빌드 | `npm run build` | `pnpm build` |
| 로컬 점검 | `npm run check` | `pnpm check` |
| 전체 테스트 | `npm test` | `pnpm test` |

전체 테스트는 빌드와 API 점검 후 로컬 모의 테스트를 실행합니다. 빌드 중 음성 라이브러리를 확인하고 `dist`를 생성합니다. 의존성을 바꾸면 두 잠금 파일을 갱신하고 두 패키지 관리자로 각각 설치와 테스트를 확인하세요.

</details>

## 라이선스

Copyright (c) 2026 geek-old-bai · [MIT](LICENSE) · [저장소](https://github.com/geek-old-bai/dsh-xiaozhi-client)

저작권 및 라이선스 고지를 유지하면 자체 코드를 상업적으로 사용, 수정, 재배포할 수 있습니다. 타사 라이브러리와 모델에는 [별도 조건](THIRD_PARTY_NOTICES.md)이 적용됩니다. 독립적으로 개발한 클라이언트입니다.
