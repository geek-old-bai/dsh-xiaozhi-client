// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

/** Type-only entry for frontend plugins. DSH injects the live service. */
export type ReportMode = 'client' | 'custom' | 'off'
export interface TaskReportsUI {
  mode(): ReportMode
  /** An extension currently controls whether built-in reports are available. */
  managed?(): boolean
  /** Defaults to local for official calls and text for self-hosted calls. */
  delivery(value?: 'xiaozhi' | 'local', server?: ServerProfile['kind']): 'xiaozhi' | 'local'
  localReadout(value?: boolean): boolean
  enabled(value: boolean): boolean
  /** Return the disposer from ctx.effect. Custom registers its own MCP separately. */
  use(mode: ReportMode): () => void
  subscribe(listener: (mode: ReportMode) => void): () => void
}
export type ServerProfile =
  | { kind: 'official' }
  | {
      kind: 'selfHosted'
      ota: string
    }
export type VoicePhase =
  | 'idle'
  | 'preparing'
  | 'connecting'
  | 'permission'
  | 'ready'
  | 'hearing'
  | 'waiting'
  | 'speaking'
export interface VoiceOptions {
  vad: 'silero' | 'adaptive' | 'webrtc'
  echo: 'aec3' | 'prefer' | 'require' | 'off'
  wake: 'off' | 'sherpa' | 'windows' | 'template'
}
export interface PanelState extends VoiceOptions {
  phase: VoicePhase
  /** The desktop session has not yet been verified. No microphone input is allowed. */
  inputPaused?: boolean
  /** Desktop checks are still retrying after a sustained pause. */
  inputDelayed?: boolean
  typed: boolean
  server: Readonly<ServerProfile>
  /** Local activity flag. Independent of sharing task reports. */
  taskRunning?: boolean
  /** A local receipt listener is armed. The microphone is off. */
  awaitingReport?: boolean
  /** Local playback leaves the official MCP inbox intact. */
  localReading?: boolean
  unreadReports?: number
  armed: boolean
  word: string
  message: string
  userText: string
  assistantText: string
  /** Previous turns of this mounted panel. Never persisted. */
  history: readonly Readonly<{ userText: string; assistantText: string }>[]
  binding: 'unknown' | 'checking' | 'code' | 'pending' | 'bound' | 'failed'
  /** Ephemeral. Never log, persist or forward. */
  code: string
}
export interface PanelContext {
  readonly signal: AbortSignal
  snapshot(): Readonly<PanelState>
  subscribe(listener: (state: Readonly<PanelState>) => void): () => void
  /** Changes are accepted only when disconnected. */
  selectServer(profile: ServerProfile): boolean
  start(): Promise<void>
  /** Returns false without dialing when the official protocol has no text input. */
  send(text: string): Promise<boolean>
  hangup(): void
  clearHistory(): void
  wake(): void
  interrupt(): void
  /** Starts automatic checks only after the code arrives. */
  getCode(): Promise<void>
  /** Stop waiting and discard the transient code without unpairing. */
  cancelBinding(): void
  verify(): Promise<void>
  configure(settings: Partial<VoiceOptions>): void
}
export type Render<T> = (target: T, panel: PanelContext) => void | (() => void)
export interface PanelOptions {
  title?: string
  hidden?: readonly ('binding' | 'settings' | 'text' | 'transcript' | 'floating')[]
  accent?: string
  labels?: Partial<Record<'start' | 'hangup' | 'wake' | 'interrupt' | 'getCode' | 'verify', string>>
  slots?: Partial<Record<'header' | 'controls' | 'footer', Render<HTMLElement>>>
  /** Replaces the entire built-in view. The root is dedicated to this mount. */
  render?: (
    root: ShadowRoot,
    panel: PanelContext,
    mountDefault: (host: HTMLElement, options?: Omit<PanelOptions, 'render'>) => void,
  ) => void | (() => void)
}
export interface ClientLocale {
  current(): string
  subscribe(fn: () => void): () => void
  text(source: string, extra?: Readonly<Record<string, readonly string[]>>): string
  bind(root: ShadowRoot, extra?: Readonly<Record<string, readonly string[]>>): () => void
}
export interface ClientVisibility {
  /** Show the DSH sidebar entry. Does not dispose the panel or stop the session. */
  sidebar?: boolean
  /** Show the floating robot if also allowed by the client's own settings. */
  floating?: boolean
}
export interface VisibilityControl {
  /** Replace this extension's policy. Omitted fields permit the default. */
  update(options: ClientVisibility): void
  /** Remove this extension's policy without changing anyone else's settings. */
  dispose(): void
}
export interface XiaozhiUI {
  /** Available from 0.6.9. Each extension owns a separate, reversible policy. */
  controlVisibility?(options: ClientVisibility): VisibilityControl
  /** Format an assistant caption for a custom view, without running tools. */
  toolCaption?(raw: string, streaming?: boolean): { body: string; label: string; names: string[] }
  readonly locale: ClientLocale
  readonly panelId: string
  /** Most recent registration wins. Dispose to restore the previous renderer. */
  register(options: PanelOptions): () => void
  /** Independent view, outside the main sidebar. Use a dedicated empty host. */
  mount(host: HTMLElement, options?: PanelOptions): () => void
}
