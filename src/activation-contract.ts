// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { failures, type OtaFailure } from './official-contract.ts'

// The official console owns account sign-in and code entry. No code or identifier in this URL.
export const XIAOZHI_CONSOLE = 'https://xiaozhi.me/console/'
export const GET_CODE = 'get-activation-code'
export const CHECK_BINDING = 'check-device-binding'
export const SHOW_CODE_ONCE = 'show-this-device-code-once'
export const VERIFY_ONCE = 'check-this-device-binding-once'
export const displayMs = 5 * 60 * 1000
export const refreshMs = 15000
export const verifyMs = 3000

export type ActivationOperation = typeof GET_CODE | typeof CHECK_BINDING
export type ActivationReply =
  | { state: 'code'; code: string }
  | { state: 'pending' | 'bound' | 'refresh-needed' | 'not-required' | 'no-code' }
  | { state: 'failed'; reason: OtaFailure }

/** Only activation.code is a device code. Never infer a code from a challenge, message or other fields. */
export function sixDigits(value: unknown): string | undefined {
  if (typeof value === 'string' && /^[0-9]{6}$/.test(value)) return value
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 100_000 && value < 1_000_000)
    return String(value)
  return undefined
}

/** The live view only accepts a small set of fields. This value must never be persisted. */
export function activationReply(value: unknown): ActivationReply | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const data = value as ActivationReply
  const { state } = data
  switch (state) {
    case 'code': {
      const code = sixDigits(data.code)
      if (code) return { state, code }
      return
    }
    case 'pending':
    case 'bound':
    case 'refresh-needed':
    case 'not-required':
    case 'no-code':
      return { state }
    case 'failed':
      if (typeof data.reason === 'string' && Object.hasOwn(failures, data.reason))
        return { state, reason: data.reason }
      return
  }
}
