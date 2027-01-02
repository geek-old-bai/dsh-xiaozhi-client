// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

// This TypeScript function runs inside macOS's built-in scripting bridge.
// Only the fixed word "state" enters the helper. Only an enum leaves it.
type Data = { length: number }
declare const Ref: new () => object
declare const ObjC: {
  import(name: string): void
  bindFunction(name: string, signature: [string, string[]]): void
  castRefToObject(value: unknown): unknown
  deepUnwrap(value: unknown): Record<string, unknown>
}
declare const $: {
  (text: string): { dataUsingEncoding(encoding: number): Data }
  NSUTF8StringEncoding: number
  NSFileHandle: {
    fileHandleWithStandardInput: { availableData: Data }
    fileHandleWithStandardOutput: { writeData(data: Data): void }
  }
  NSString: { alloc: { initWithDataEncoding(data: Data, encoding: number): { js: string } } }
  NSBundle: { bundleWithPath(path: string): { load: boolean } }
  NSProcessInfo: { processInfo: { systemUptime: number } }
  CGSessionCopyCurrentDictionary(): unknown
}

export function macCallState() {
  ObjC.import('Foundation')
  try {
    ObjC.import('CoreGraphics')
  } catch {
    // Some JXA installations have the framework but no bridge metadata.
    if (!$.NSBundle.bundleWithPath('/System/Library/Frameworks/CoreGraphics.framework').load) return
  }
  if (typeof $.CGSessionCopyCurrentDictionary === 'undefined')
    ObjC.bindFunction('CGSessionCopyCurrentDictionary', ['id', []])
  // The entire function is passed to osascript. Keep the converters inside it.
  function flag(value: unknown) {
    if (value === true || value === 1) return true
    if (value === false || value === 0) return false
    return undefined
  }
  function session(raw: unknown) {
    if (!raw) return
    if (typeof Ref === 'function' && raw instanceof Ref)
      return ObjC.deepUnwrap(ObjC.castRefToObject(raw))
    try {
      const value = ObjC.deepUnwrap(raw)
      if (value && typeof value === 'object') return value
    } catch {
      // A reference may come from a bridge that doesn't expose a Ref constructor.
    }
    return ObjC.deepUnwrap(ObjC.castRefToObject(raw))
  }
  const input = $.NSFileHandle.fileHandleWithStandardInput
  const output = $.NSFileHandle.fileHandleWithStandardOutput
  let offset: number | undefined
  while (true) {
    const request = input.availableData
    if (
      !request.length ||
      $.NSString.alloc.initWithDataEncoding(request, $.NSUTF8StringEncoding).js !== 'state\n'
    )
      return
    let state = 'unknown'
    try {
      const current = Date.now() - $.NSProcessInfo.processInfo.systemUptime * 1000
      const raw = $.CGSessionCopyCurrentDictionary()
      // Depending on bridge metadata, Core Graphics returns either a
      // CFDictionaryRef or a toll-free bridged NSDictionary.
      const user = session(raw)
      const locked = user?.CGSSessionScreenIsLocked
      const consoleActive = flag(user?.kCGSSessionOnConsoleKey)
      if (offset !== undefined && Math.abs(offset - current) > 1000) state = 'suspended'
      else if (flag(locked) === true || consoleActive === false) state = 'locked'
      else if (
        (locked === undefined || flag(locked) === false) &&
        consoleActive === true &&
        flag(user?.kCGSessionLoginDoneKey) === true &&
        Number.isFinite(current)
      )
        state = 'shown'
      offset = current
    } catch {
      // The renderer stays muted until an unlocked console is confirmed.
    }
    output.writeData($(state + '\n').dataUsingEncoding($.NSUTF8StringEncoding))
  }
}
