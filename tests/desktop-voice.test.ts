// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { runInNewContext } from 'node:vm'
import { CallWindow, desktopWindow } from '../src/call-window.ts'
import { type HostWindow, WINDOW_TAG } from '../src/window-contract.ts'
import { macCallState } from '../src/mac-call-state.ts'
import { createXiaozhiService } from '../src/service.ts'
import { defaults } from '../src/audio/settings.ts'
import { createWindowHandler } from '../src/window-host.ts'
import { clientVersion, voiceRevision } from '../src/voice-contract.ts'

const flush = () => new Promise<void>((resolve) => setImmediate(resolve))
function globalValue(t: TestContext, name: string, value: unknown) {
  const initial = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { value, configurable: true })
  t.after(() => {
    if (initial) Object.defineProperty(globalThis, name, initial)
    else Reflect.deleteProperty(globalThis, name)
  })
}
function monitor(background = true) {
  const events: (boolean | string)[] = []
  let clock = 1000
  const controller = new AbortController()
  let send!: (value: HostWindow) => void
  const surface = new CallWindow(
    () =>
      new Promise((resolve) => {
        send = resolve
      }),
    () => clock,
    background,
  )
  surface.bind(
    controller.signal,
    (mute) => events.push(mute),
    (reason) => events.push(reason),
  )
  return {
    surface,
    controller,
    events,
    async reply(value: HostWindow, ms = 200) {
      clock += ms
      send(value)
      await flush()
    },
  }
}

test('an established desktop call survives focus changes and minimizing with or without CUA', async () => {
  const { surface, controller, events, reply } = monitor()
  assert.equal(surface.verified, false)
  await reply('front')
  assert.equal(surface.verified, true)
  surface.change(true)
  assert.equal(surface.retained, true)
  assert.equal(surface.verified, false)
  await reply('front') // pending check from before the transition
  assert.equal(surface.verified, false)
  await reply('minimized')
  assert.equal(surface.verified, true)
  surface.computer('start')
  surface.computer('revoke')
  await reply('shown')
  assert.equal(surface.verified, true)
  surface.change(false)
  await reply('shown')
  assert.equal(surface.verified, false)
  await reply('front')
  assert.deepEqual(events, [true, false, true, false, true, false])
  controller.abort()
  await reply('shown')
  assert.equal(surface.retained, false)
  assert.equal(surface.verified, false)
})

test('unknown, delayed and stale desktop reports never release audio', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { surface, controller, reply, events } = monitor()
  await reply('shown')
  await reply('unknown')
  assert.equal(surface.verified, false)
  assert.equal(surface.retained, true)
  t.mock.timers.tick(900)
  await flush()
  await reply('minimized', 1300)
  assert.equal(surface.verified, false)
  await reply('minimized')
  assert.equal(surface.verified, true)
  assert.deepEqual(events, [true, false, true, false])
  controller.abort()
})

test('locking, sleeping, hiding the app and disabling background voice release capture', async () => {
  for (const state of ['locked', 'hidden', 'suspended', 'minimized', 'gap'] as const) {
    const { surface, events, reply } = monitor(state !== 'minimized')
    await reply('front')
    if (state === 'gap') await reply('shown', 60000)
    else await reply(state)
    assert.deepEqual(events, [true, false, true, state === 'gap' ? 'suspended' : state])
    assert.equal(surface.verified, false)
    assert.equal(surface.retained, false)
  }
})

test('desktop voice is available only on the DSH app origin and respects local preferences', (t) => {
  const life = new AbortController()
  t.after(() => life.abort())
  let background = true
  const service = createXiaozhiService(life.signal)
  globalValue(t, 'window', {
    localStorage: { getItem: () => JSON.stringify({ ...defaults, cuaContinue: background }) },
  })
  const url = new URL('dsh-app://app/')
  globalValue(t, 'location', url)
  const system = { platform: 'Win32' }
  globalValue(t, 'navigator', system)
  for (const platform of ['Win32', 'MacIntel']) {
    system.platform = platform
    const link = service.createDesktopVoice()
    assert.ok(link)
    assert.ok(Object.isFrozen(link.surface))
    assert.equal(link.surface.retained, false)
    assert.equal('bind' in link.surface, false)
    assert.equal(link.surface.verified, false)
    background = false
    assert.equal(service.createDesktopVoice(), undefined)
    background = true
  }
  system.platform = 'Linux'
  assert.equal(desktopWindow(), undefined)
  system.platform = 'Win32'
  url.hostname = 'shell'
  assert.equal(desktopWindow(), undefined)
  globalValue(t, 'location', new URL('http://localhost/'))
  assert.equal(service.createDesktopVoice(), undefined)
})

test('the native monitor only accepts state/watch with no external window identity', async () => {
  const life = new AbortController()
  let reads = 0
  const handler = createWindowHandler(life.signal, () => ({
    close() {},
    async read() {
      reads++
      return 'minimized'
    },
  }))
  const ask = (msg: unknown) =>
    handler(
      new Request('http://localhost/call-window', {
        method: 'POST',
        headers: { 'x-xiaozhi-voice': WINDOW_TAG, 'content-type': 'application/json' },
        body: JSON.stringify(msg),
      }),
    )
  try {
    for (const input of [{ op: 'state', pid: 7 }, { op: 'watch', title: 'other' }, { op: 'run' }])
      assert.equal((await ask(input)).status, 400)
    assert.equal(reads, 0)
    assert.deepEqual(await (await ask({ op: 'state' })).json(), { ok: true, state: 'minimized' })
    assert.equal(reads, 1)
  } finally {
    life.abort()
  }
})

function readMacSessions(
  input: unknown[],
  opts: { sleep?: boolean; ref?: boolean; manualBind?: boolean; opaque?: boolean } = {},
) {
  const checks = [...input]
  const output: string[] = []
  class Ref {
    row: unknown
    constructor(row: unknown) {
      this.row = row
    }
  }
  const next = () => (opts.ref ? new Ref(checks.shift()) : checks.shift())
  const bridge = Object.assign((text: string) => ({ dataUsingEncoding: () => text }), {
    NSFileHandle: {
      fileHandleWithStandardInput: {
        get availableData() {
          return checks.length ? 'state\n' : ''
        },
      },
      fileHandleWithStandardOutput: { writeData: (s: string) => output.push(s.trim()) },
    },
    NSString: { alloc: { initWithDataEncoding: (js: string) => ({ js }) } },
    NSProcessInfo: { processInfo: { systemUptime: 1 } },
    CGSessionCopyCurrentDictionary: opts.manualBind ? undefined : next,
  })
  runInNewContext(
    '(' + macCallState.toString() + ')()',
    {
      $: bridge,
      Ref: opts.opaque ? undefined : Ref,
      ObjC: {
        import() {},
        bindFunction(name: string) {
          assert.equal(name, 'CGSessionCopyCurrentDictionary')
          bridge.CGSessionCopyCurrentDictionary = next
        },
        castRefToObject: (ref: Ref) => ref.row,
        deepUnwrap: (v: unknown) => (v instanceof Ref ? undefined : v),
      },
      Date: { now: () => (opts.sleep && checks.length === 1 ? 30000 : 1000) },
    },
    { timeout: 1000 },
  )
  return output
}

test('macOS helper only allows a verified logged-in console and detects sleep', () => {
  const good = { kCGSSessionOnConsoleKey: true, kCGSessionLoginDoneKey: true }
  const checks = [
    good,
    {},
    { ...good, CGSSessionScreenIsLocked: true },
    { ...good, kCGSSessionOnConsoleKey: false },
    good,
  ]
  assert.deepEqual(readMacSessions(checks, { sleep: true }), [
    'shown', 'unknown', 'locked', 'locked', 'suspended',
  ])
})

test('Mac desktop verification accepts bridged flags without trusting missing or malformed values', () => {
  const loggedIn = { kCGSSessionOnConsoleKey: 1, kCGSessionLoginDoneKey: 1 }
  const samples = [
    loggedIn,
    { ...loggedIn, CGSSessionScreenIsLocked: 0 },
    { ...loggedIn, CGSSessionScreenIsLocked: 1 },
    { ...loggedIn, kCGSSessionOnConsoleKey: 0 },
    { ...loggedIn, kCGSessionLoginDoneKey: 0 },
    { ...loggedIn, kCGSSessionOnConsoleKey: '1' },
    { ...loggedIn, CGSSessionScreenIsLocked: 'false' },
    { ...loggedIn, CGSSessionScreenIsLocked: null },
    { ...loggedIn, kCGSessionLoginDoneKey: 2 },
    { kCGSSessionOnConsoleKey: true },
    null,
  ]
  for (const opts of [{}, { ref: true }, { ref: true, opaque: true }, { manualBind: true }]) {
    assert.deepEqual(readMacSessions(samples, opts), [
      'shown', 'shown', 'locked', 'locked',
      'unknown', 'unknown', 'unknown', 'unknown', 'unknown', 'unknown', 'unknown',
    ])
  }
})

test('macOS desktop can read the native GUI session without microphone or screen capture', {
  skip: process.platform !== 'darwin',
}, () => {
  const status = execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', '(' + macCallState.toString() + ')()'], {
    encoding: 'utf8',
    input: 'state\n',
    timeout: 10000,
  }).trim()
  assert.match(status, /^(shown|locked)$/u, 'Run on a Mac with a logged-in desktop session')
})

test('the Dive service controls the actual input track, keeps its permission and releases it on lock', async (t) => {
  const life = new AbortController()
  t.after(() => life.abort())
  const track = Object.assign(new EventTarget(), {
    enabled: true,
    readyState: 'live',
    stop() {
      this.readyState = 'ended'
    },
  })
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  const page = Object.assign(new EventTarget(), { hidden: false })
  const channel = () => ({ connect() {}, disconnect() {} })
  let send!: (state: HostWindow) => void
  let opens = 0
  const reasons: string[] = []
  const prefs = { ...defaults, wake: 'off', vad: 'adaptive', echo: 'off' }
  const worklet = class {
    port = { close() {}, onmessage: (_packet: unknown) => {} }
    constructor() {
      setImmediate(() =>
        this.port.onmessage({ data: { pcm: new Int16Array(320), ref: new Float32Array(320), first: 0 } }),
      )
    }
    disconnect() {}
  }
  const screen = Object.assign(new EventTarget(), {
    AudioWorkletNode: worklet,
    localStorage: { getItem: () => JSON.stringify(prefs) },
  })
  Object.assign(screen, { top: screen })
  globalValue(t, 'window', screen)
  globalValue(t, 'document', page)
  globalValue(t, 'AudioWorkletNode', worklet)
  globalValue(t, '__XIAOZHI_WORKLET__', '')
  globalValue(
    t,
    'AudioContext',
    class {
      currentTime = 0
      sampleRate = 16000
      audioWorklet = { addModule: async () => {} }
      createMediaStreamSource = channel
      createGain = channel
      async resume() {}
      async close() {}
    },
  )
  globalValue(t, 'location', new URL('dsh-app://app/'))
  globalValue(t, 'navigator', {
    platform: 'Win32',
    mediaDevices: {
      async getUserMedia() {
        opens++
        return stream
      },
    },
  })
  globalValue(
    t,
    'fetch',
    (url: string) =>
      new Promise<Response>((resolve) => {
        assert.match(url, /\/call-window$/u)
        send = (state) => resolve(Response.json({ ok: true, state }))
      }),
  )
  const bridge = createXiaozhiService(life.signal).createDesktopVoice()!
  await bridge.open(life.signal, {
    lost: (_, reason) => reasons.push(reason ?? 'unknown'),
    start() {},
    noise() {},
    utterance() {},
  })
  assert.equal(track.enabled, false)
  send('front')
  await flush()
  assert.equal(track.enabled, true)
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  assert.equal(track.enabled, false)
  assert.equal(bridge.surface.retained, true)
  send('shown')
  await flush()
  assert.equal(track.enabled, false)
  send('minimized')
  await flush()
  assert.equal(track.enabled, true)
  assert.equal(opens, 1)
  send('locked')
  await flush()
  assert.equal(track.readyState, 'ended')
  assert.equal(bridge.surface.retained, false)
  assert.deepEqual(reasons, ['locked'])
})

// Load the actual bundled DSH service. All browser capabilities stay inside
// this VM. The only accepted fetch is the local desktop verification route.
async function macSpaces(t: TestContext, background = true, switchBeforeFirstFrame = false) {
  type Client = ReturnType<typeof createXiaozhiService>
  type Entry = { factory(r: object): { apply(ctx: object): void } }
  const life = new AbortController()
  t.after(() => life.abort())
  const page = Object.assign(new EventTarget(), { hidden: false })
  const track = Object.assign(new EventTarget(), {
    enabled: true,
    readyState: 'live',
    stop() {
      this.readyState = 'ended'
    },
  })
  const counts = { opens: 0, voices: 0 }
  const lost: string[] = []
  const settings = { ...defaults, wake: 'off', vad: 'adaptive', echo: 'off', cuaContinue: background }
  let entry!: Entry
  let client!: Client
  let pending: ((response: Response) => void) | undefined
  let post!: (value: number, first?: number) => Int16Array
  let time = 0
  const channel = () => ({ connect() {}, disconnect() {} })
  class Worklet {
    port = { close() {}, onmessage: (_packet: unknown) => {} }
    constructor() {
      post = (value, first = time * 16000) => {
        const pcm = new Int16Array(320).fill(value)
        this.port.onmessage({ data: { first, pcm, ref: new Float32Array(320) } })
        return pcm
      }
      setImmediate(() => {
        if (switchBeforeFirstFrame) {
          page.hidden = true
          page.dispatchEvent(new Event('visibilitychange'))
        }
        post(0)
      })
    }
    disconnect() {}
  }
  const screen = Object.assign(new EventTarget(), {
    __ModuleLoader__: {
      load(value: Entry) {
        entry = value
      },
    },
    AudioWorkletNode: Worklet,
    localStorage: { getItem: () => JSON.stringify(settings) },
  })
  Object.assign(screen, { top: screen })
  runInNewContext(readFileSync(new URL('../dist/client.js', import.meta.url), 'utf8'), {
    window: screen,
    document: page,
    location: new URL('dsh-app://app/'),
    navigator: {
      platform: 'MacIntel',
      mediaDevices: {
        async getUserMedia() {
          counts.opens++
          return { getAudioTracks: () => [track], getTracks: () => [track] }
        },
      },
    },
    AudioWorkletNode: Worklet,
    AudioContext: class {
      get currentTime() {
        return time
      }
      sampleRate = 16000
      audioWorklet = { addModule: async () => {} }
      createMediaStreamSource = channel
      createGain = channel
      async resume() {}
      async close() {}
    },
    fetch(url: string, init: RequestInit) {
      if (JSON.parse(String(init.body)).op === 'probe') {
        return Promise.resolve(Response.json({
          ok: true,
          channel: new Headers(init.headers).get('x-xiaozhi-voice'),
          version: clientVersion,
          revision: voiceRevision,
        }))
      }
      assert.match(url, /\/call-window$/u)
      assert.equal(pending, undefined)
      return new Promise<Response>((resolve) => {
        pending = resolve
      })
    },
    URL,
    AbortController,
    AbortSignal,
    Blob,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Int16Array,
    Float32Array,
    setTimeout,
    clearTimeout,
    console,
  })
  entry.factory({}).apply({
    effect(init: () => () => void) {
      life.signal.addEventListener('abort', init(), { once: true })
    },
    provide(key: string, service: Client) {
      assert.equal(key, 'xiaozhiClient')
      client = service
    },
  })
  const voice = client.createDesktopVoice()
  assert.equal(!!voice, background)
  // This is the same choice as XiaozhiDive's bindClient().
  const open = voice?.open ?? client.openVoice
  await open(life.signal, {
    lost: (_, reason) => lost.push(reason ?? 'audio'),
    start() {
      counts.voices++
    },
    noise() {},
    utterance() {},
  })
  async function reply(state: HostWindow) {
    assert.ok(pending)
    const answer = pending
    pending = undefined
    answer(Response.json({ ok: true, state }))
    await flush()
  }
  return {
    track,
    counts,
    lost,
    voice,
    reply,
    check: () => client.checkVoiceRoutes(life.signal, { desktopState: true }),
    change(hidden: boolean) {
      page.hidden = hidden
      page.dispatchEvent(new Event('visibilitychange'))
    },
    frame: () => post(6000),
    backlog() {
      time += 2
      return post(6000, 0)
    },
  }
}

test('Mac call recovers from an unavailable initial check, and self-test cannot steal a lock event', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { track, counts, lost, reply, check, frame } = await macSpaces(t)
  await reply('unknown')
  assert.equal(track.enabled, false)
  assert.ok(frame().every((s) => s === 0))
  assert.equal((await check()).ok, false)
  t.mock.timers.tick(900)
  await flush()
  await reply('shown')
  assert.equal(track.enabled, true)
  assert.equal((await check()).ok, true)
  assert.equal(counts.opens, 1)
  await reply('locked')
  assert.equal(track.readyState, 'ended')
  assert.deepEqual(lost, ['locked'])
})

test('switching Mac Spaces between capture permission and the first frame retains the same muted track', async (t) => {
  const { track, counts, lost, reply, voice } = await macSpaces(t, true, true)
  assert.ok(voice?.surface.retained)
  assert.equal(track.enabled, false)
  await reply('shown')
  assert.equal(track.enabled, false)
  await reply('shown')
  assert.equal(track.enabled, true)
  assert.deepEqual(lost, [])
  assert.equal(counts.opens, 1)
})

test('packaged Mac voice stays connected over repeated Space switches, then releases on lock', async (t) => {
  const { track, counts, lost, voice, reply, change, frame, backlog } = await macSpaces(t)
  assert.ok(voice)
  assert.equal(track.enabled, false)
  await reply('shown')
  assert.equal(track.enabled, true)
  for (const hidden of [true, false, true, false, true]) {
    change(hidden)
    assert.equal(voice.surface.retained, true)
    assert.equal(track.enabled, false)
    assert.ok(frame().every((s) => s === 0))
    await reply('shown') // Previous Space's in-flight sample is stale.
    assert.equal(track.enabled, false)
    await reply('shown')
    assert.equal(track.enabled, true)
    assert.equal(track.readyState, 'live')
    assert.equal(counts.opens, 1)
    for (let i = 0; i < 8; i++) frame()
  }
  assert.equal(counts.voices, 5)
  assert.ok(backlog().every((s) => s === 0))
  assert.equal(track.enabled, false)
  assert.equal(voice.surface.retained, true)
  await reply('shown')
  await reply('shown')
  assert.equal(track.enabled, true)
  assert.deepEqual(lost, [])
  change(false)
  change(true)
  await reply('locked')
  assert.equal(track.readyState, 'ended')
  assert.equal(voice.surface.retained, false)
  assert.deepEqual(lost, ['locked'])
  change(false)
  assert.equal(counts.opens, 1)
})

test('packaged Mac voice honors disabled background capture when leaving a Space', async (t) => {
  const { track, counts, lost, change } = await macSpaces(t, false)
  assert.equal(track.enabled, true)
  change(true)
  assert.equal(track.readyState, 'ended')
  assert.deepEqual(lost, ['hidden'])
  change(false)
  assert.equal(counts.opens, 1)
})
