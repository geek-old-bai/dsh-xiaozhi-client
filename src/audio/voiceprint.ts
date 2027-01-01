// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

/** Local speaker-voiceprint store and pure matching helpers.
 * Embeddings never leave this machine; the original enrollment audio is not kept. */

export const voiceprintMinimumSeconds = 0.8

export type VoiceprintOwner = {
  id: 'owner'
  name: string
  embeddings: Float32Array[]
  updatedAt: number
}

const DB_NAME = 'dsh-xiaozhi-voiceprint'
const STORE = 'speakers'
const OWNER_KEY = 'owner'

export function normalizeEmbedding(vector: Float32Array): Float32Array {
  let sum = 0
  for (let i = 0; i < vector.length; i++) sum += vector[i] * vector[i]
  const norm = Math.sqrt(sum) || 1
  const out = new Float32Array(vector.length)
  for (let i = 0; i < vector.length; i++) out[i] = vector[i] / norm
  return out
}

export function cosine(a: Float32Array, b: Float32Array): number {
  if (!a.length || a.length !== b.length) return 0
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i]
  return sum
}

/** Mean of the enrolled clips, re-normalised to unit length. */
export function voiceprintCentroid(embeddings: Float32Array[]): Float32Array | undefined {
  if (!embeddings.length) return undefined
  const dim = embeddings[0].length
  if (!dim) return undefined
  const sum = new Float32Array(dim)
  let count = 0
  for (const e of embeddings) {
    if (e.length !== dim) continue
    for (let i = 0; i < dim; i++) sum[i] += e[i]
    count++
  }
  if (!count) return undefined
  return normalizeEmbedding(sum)
}

/** Best cosine evidence for the owner: the enrolled centroid and every
 * enrolled clip (max). Real recordings differ in level and tone; one clip can
 * be a little off without dragging down the whole match. */
export function ownerScore(probe: Float32Array, owner: VoiceprintOwner | undefined): number {
  if (!owner) return 0
  const centroid = voiceprintCentroid(owner.embeddings)
  if (!centroid || probe.length !== centroid.length) return 0
  const p = normalizeEmbedding(probe)
  let best = cosine(p, centroid)
  for (const e of owner.embeddings) {
    if (e.length !== p.length) continue
    best = Math.max(best, cosine(p, normalizeEmbedding(e)))
  }
  return best
}

export function matchOwner(
  probe: Float32Array,
  owner: VoiceprintOwner | undefined,
  threshold: number,
): { match: boolean; score: number } {
  if (!owner) return { match: false, score: 0 }
  const centroid = voiceprintCentroid(owner.embeddings)
  if (!centroid || probe.length !== centroid.length) return { match: false, score: 0 }
  const score = ownerScore(probe, owner)
  return { match: score >= threshold, score }
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('当前环境不支持本机声纹库。'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开本机声纹库。'))
  })
}

async function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = action(tx.objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('声纹库读写失败。'))
      tx.onabort = () => reject(tx.error ?? new Error('声纹库读写失败。'))
    })
  } finally {
    db.close()
  }
}

export async function getOwnerVoiceprint(): Promise<VoiceprintOwner | undefined> {
  const value = await transaction<VoiceprintOwner | undefined>('readonly', (store) => store.get(OWNER_KEY))
  if (!value || !Array.isArray(value.embeddings) || !value.embeddings.length) return undefined
  return {
    id: OWNER_KEY,
    name: typeof value.name === 'string' && value.name ? value.name : '我',
    embeddings: value.embeddings.map((e) => (e instanceof Float32Array ? e : new Float32Array(e))),
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : 0,
  }
}

export async function saveOwnerVoiceprint(
  name: string,
  embeddings: Float32Array[],
): Promise<VoiceprintOwner> {
  if (!embeddings.length) throw new Error('至少要有一段有效录音。')
  const record: VoiceprintOwner = {
    id: OWNER_KEY,
    name: name.trim() || '我',
    embeddings: embeddings.map(normalizeEmbedding),
    updatedAt: Date.now(),
  }
  await transaction('readwrite', (store) => store.put(record))
  return record
}

export async function removeOwnerVoiceprint(): Promise<void> {
  await transaction('readwrite', (store) => store.delete(OWNER_KEY))
}
