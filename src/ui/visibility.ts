// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import type { ClientVisibility, VisibilityControl } from '../../types/ui.d.ts'

type State = Readonly<Required<ClientVisibility>>
type Listener = (value: State) => void

// A UI extension can hide the two entry points independently. Revoking one
// extension's policy must never override another extension or the user.
export function createVisibility(lifetime: AbortSignal) {
  const scopes = new Map<symbol, ClientVisibility>()
  const listeners = new Set<Listener>()
  let value: State = Object.freeze({ sidebar: true, floating: true })
  function refresh() {
    let sidebar = true,
      floating = true
    for (const policy of scopes.values()) {
      sidebar &&= policy.sidebar !== false
      floating &&= policy.floating !== false
    }
    if (sidebar === value.sidebar && floating === value.floating) return
    value = Object.freeze({ sidebar, floating })
    for (const fn of listeners) fn(value)
  }
  lifetime.addEventListener(
    'abort',
    () => {
      listeners.clear()
      scopes.clear()
    },
    { once: true },
  )
  return {
    get: () => value,
    subscribe(listener: Listener) {
      if (!lifetime.aborted) listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    control(options: ClientVisibility): VisibilityControl {
      lifetime.throwIfAborted()
      const id = Symbol()
      const update = (next: ClientVisibility) => {
        if (lifetime.aborted || !scopes.has(id)) return
        scopes.set(id, { sidebar: next.sidebar, floating: next.floating })
        refresh()
      }
      scopes.set(id, {})
      update(options)
      return {
        update,
        dispose() {
          if (scopes.delete(id)) refresh()
        },
      }
    },
  }
}

export type Visibility = ReturnType<typeof createVisibility>

/** Reconcile only the registration we own. The main panel, settings,
 * shared controller and any other DSH sidebar slots keep their lifetimes. */
export function bindSidebarEntry(
  visibility: Visibility,
  register: () => () => void,
  onLanguage: (fn: () => void) => () => void,
) {
  let release: (() => void) | undefined
  const unmount = () => {
    release?.()
    release = undefined
  }
  const apply = () => {
    if (visibility.get().sidebar) release ??= register()
    else unmount()
  }
  apply()
  const off = visibility.subscribe(apply)
  const unwatch = onLanguage(() => {
    unmount()
    apply()
  })
  return () => {
    off()
    unwatch()
    unmount()
  }
}
