// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cosine,
  matchOwner,
  normalizeEmbedding,
  ownerScore,
  voiceprintCentroid,
  type VoiceprintOwner,
} from '../src/audio/voiceprint.ts'

function unit(values: number[]) {
  return normalizeEmbedding(Float32Array.from(values))
}

test('cosine of normalised embeddings matches the dot product', () => {
  const a = unit([1, 0, 0, 1])
  const b = unit([1, 1, 0, 0])
  assert.ok(Math.abs(cosine(a, b) - 0.5) < 1e-6)
  assert.ok(Math.abs(cosine(a, a) - 1) < 1e-6)
})

test('owner centroid and threshold decide known versus other speakers', () => {
  const owner: VoiceprintOwner = {
    id: 'owner',
    name: '我',
    embeddings: [unit([1, 0, 0, 0]), unit([0.96, 0.28, 0, 0])],
    updatedAt: 1,
  }
  const centroid = voiceprintCentroid(owner.embeddings)!
  assert.ok(Math.abs(Math.hypot(...centroid) - 1) < 1e-6)
  const self = matchOwner(Float32Array.from([1, 0.05, 0, 0]), owner, 0.55)
  assert.equal(self.match, true)
  assert.ok(self.score > 0.9)
  const other = matchOwner(Float32Array.from([0, 0, 1, 0]), owner, 0.55)
  assert.equal(other.match, false)
  assert.ok(Math.abs(other.score) < 1e-6)
})

test('a missing owner never matches', () => {
  const result = matchOwner(Float32Array.from([1, 0]), undefined, 0)
  assert.deepEqual(result, { match: false, score: 0 })
})

test('a higher threshold can reject the same probe', () => {
  const owner: VoiceprintOwner = {
    id: 'owner',
    name: '我',
    embeddings: [unit([1, 0, 0, 0])],
    updatedAt: 1,
  }
  const probe = Float32Array.from([0.6, 0.8, 0, 0])
  assert.equal(matchOwner(probe, owner, 0.55).match, true)
  assert.equal(matchOwner(probe, owner, 0.7).match, false)
})

test('dimension mismatch is rejected', () => {
  const owner: VoiceprintOwner = {
    id: 'owner',
    name: '我',
    embeddings: [unit([1, 0, 0])],
    updatedAt: 1,
  }
  assert.deepEqual(matchOwner(Float32Array.from([1, 0]), owner, 0.1), { match: false, score: 0 })
})

test('owner score keeps the best evidence of centroid and each enrolled clip', () => {
  const owner: VoiceprintOwner = {
    id: 'owner',
    name: '我',
    embeddings: [unit([1, 0, 0, 0]), unit([0, 1, 0, 0])],
    updatedAt: 1,
  }
  // The orthonormal centroid would give 0.707; the matching clip gives 1.
  assert.ok(Math.abs(ownerScore(Float32Array.from([1, 0, 0, 0]), owner) - 1) < 1e-6)
  assert.ok(Math.abs(ownerScore(Float32Array.from([0, 0, 1, 0]), owner)) < 1e-6)
})
