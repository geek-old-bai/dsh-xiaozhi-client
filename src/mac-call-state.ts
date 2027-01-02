// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

// This TypeScript function runs inside macOS's built-in scripting bridge.
// Only the fixed word "state" enters the helper. Only an enum leaves it.
type Data = { length: number }
declare const ObjC: {
  import(name: string): void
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
  NSProcessInfo: { processInfo: { systemUptime: number } }
  CGSessionCopyCurrentDictionary(): unknown
}

export function macCallState() {
  ObjC.import('Foundation')
  ObjC.import('CoreGraphics')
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
      const user = ObjC.deepUnwrap($.CGSessionCopyCurrentDictionary())
      if (offset !== undefined && Math.abs(offset - current) > 1000) state = 'suspended'
      else if (user.CGSSessionScreenIsLocked === true || user.kCGSSessionOnConsoleKey === false)
        state = 'locked'
      else if (
        (user.CGSSessionScreenIsLocked === undefined || user.CGSSessionScreenIsLocked === false) &&
        user.kCGSSessionOnConsoleKey === true &&
        user.kCGSessionLoginDoneKey === true &&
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
