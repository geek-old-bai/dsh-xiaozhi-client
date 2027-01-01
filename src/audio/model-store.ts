// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import { AudioSetupError } from './settings.ts'

export type ModelStore = {
  get(hash: string): Promise<ArrayBuffer | undefined>
  put(hash: string, bytes: ArrayBuffer): Promise<void>
  remove(hash: string): Promise<void>
}

export const modelDatabase = 'dsh-xiaozhi-client.weights.v1'
const denied = () => new AudioSetupError('无法使用本机模型缓存，请检查 DSH 的存储权限和可用空间。')
/** IndexedDB is scoped to the DSH origin/profile. Use a separate, short
 * transaction for each verified file so interrupted downloads can resume. */
export function indexedModels(): ModelStore {
  let active: Promise<IDBDatabase> | undefined
  function open() {
    if (!active) {
      active = new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open(modelDatabase, 1)
        let failed = false
        const timer = setTimeout(fail, 8000)
        function fail() {
          failed = true
          clearTimeout(timer)
          reject(denied())
        }
        r.onupgradeneeded = () => {
          r.result.createObjectStore('weights')
        }
        r.onblocked = r.onerror = fail
        r.onsuccess = () => {
          clearTimeout(timer)
          const db = r.result
          if (failed) {
            db.close()
            return
          }
          db.onversionchange = () => {
            db.close()
            active = undefined
          }
          db.onclose = () => {
            active = undefined
          }
          resolve(db)
        }
      }).catch(() => {
        active = undefined
        throw denied()
      })
    }
    return active
  }
  async function transaction<T>(
    mode: IDBTransactionMode,
    make: (s: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await open()
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction('weights', mode)
        const r = make(tx.objectStore('weights'))
        tx.oncomplete = () => resolve(r.result)
        tx.onerror = tx.onabort = () => reject(denied())
      })
    } catch {
      throw denied()
    }
  }
  return {
    get: (hash) => transaction('readonly', (s) => s.get(hash)),
    put: async (hash, data) => {
      await transaction('readwrite', (s) => s.put(data, hash))
    },
    remove: async (hash) => {
      await transaction('readwrite', (s) => s.delete(hash))
    },
  }
}
