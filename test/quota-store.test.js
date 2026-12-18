import test from 'node:test'
import assert from 'node:assert/strict'
import { QuotaStore } from '../lib/quota-store.js'

const account = { id: 'a', name: 'A', credentialRef: 'DSH_ZAI_CODING_PLAN_A', enabled: true }
const validPayload = {
  level: 'pro',
  windows: {
    session: { usedPercent: 20, remainingPercent: 80, resetAt: 2_000_000_000_000 },
    weekly: { usedPercent: 30, remainingPercent: 70, resetAt: 2_100_000_000_000 },
  },
}

test('refreshes once for concurrent callers and records snapshots', async () => {
  let calls = 0
  let now = 1_800_000_000_000
  const store = new QuotaStore({
    getConfig: () => ({ region: 'cn', refreshSeconds: 60, accounts: [account] }),
    resolveApiKey: async () => 'id.secret',
    fetchQuota: async () => { calls++; return validPayload },
    now: () => now,
  })
  await Promise.all([store.ensureFresh(), store.ensureFresh()])
  assert.equal(calls, 1)
  assert.equal(store.snapshotOf('a').level, 'pro')
  assert.equal(store.snapshotOf('a').windows.session.usedPercent, 20)
  await store.ensureFresh()
  assert.equal(calls, 1, 'not due yet')
  now += 61_000
  await store.ensureFresh()
  assert.equal(calls, 2)
})

test('preserves the last snapshot when a later refresh fails', async () => {
  let fail = false
  let now = 1_800_000_000_000
  const store = new QuotaStore({
    getConfig: () => ({ region: 'cn', refreshSeconds: 30, accounts: [account] }),
    resolveApiKey: async () => 'key',
    fetchQuota: async () => { if (fail) throw new Error('network down'); return validPayload },
    now: () => now,
  })
  await store.ensureFresh()
  assert.equal(store.errorOf('a'), undefined)
  fail = true
  now += 31_000
  await store.ensureFresh()
  assert.match(store.errorOf('a').message, /无法连接/)
  assert.equal(store.snapshotOf('a').level, 'pro')
  assert.equal(store.snapshotOf('a').fetchedAt, 1_800_000_000_000)
})

test('refreshes immediately after a quota reset crossing and clears errors', async () => {
  let calls = 0
  let now = 1_800_000_000_000
  const reset = now + 10_000
  const store = new QuotaStore({
    getConfig: () => ({ region: 'cn', refreshSeconds: 3600, accounts: [account] }),
    resolveApiKey: async () => 'key',
    fetchQuota: async () => {
      calls++
      if (calls === 1) return { level: 'pro', windows: { session: { usedPercent: 100, remainingPercent: 0, resetAt: reset } } }
      return { level: 'pro', windows: { session: { usedPercent: 0, remainingPercent: 100, resetAt: reset + 5 * 3_600_000 } } }
    },
    now: () => now,
  })
  await store.ensureFresh()
  now = reset + 1
  await store.ensureFresh()
  assert.equal(calls, 2)
  assert.equal(store.snapshotOf('a').windows.session.usedPercent, 0)
})

test('isolates missing keys and errors per account', async () => {
  const second = { ...account, id: 'b', name: 'B', credentialRef: 'DSH_ZAI_CODING_PLAN_B' }
  const store = new QuotaStore({
    getConfig: () => ({ region: 'cn', refreshSeconds: 60, accounts: [account, second] }),
    resolveApiKey: async value => value.id === 'a' ? 'key' : undefined,
    fetchQuota: async () => validPayload,
    now: () => 1_800_000_000_000,
  })
  await store.ensureFresh()
  assert.equal(store.snapshotOf('a').level, 'pro')
  assert.match(store.errorOf('b').message, /未配置 API Key/)
})

test('rate-limit failures create cooldown and success clears it', async () => {
  let now = 1_800_000_000_000
  const store = new QuotaStore({
    getConfig: () => ({ region: 'cn', refreshSeconds: 60, accounts: [account] }),
    resolveApiKey: async () => 'key',
    fetchQuota: async () => validPayload,
    now: () => now,
  })
  await store.ensureFresh()
  store.noteFailure('a', { code: 'RATE_LIMIT', message: 'too many requests', providerRetryAfterMs: 5000, status: 429 })
  assert.equal(store.cooldownOf('a').until, now + 5000)
  store.noteSuccess('a')
  assert.equal(store.cooldownOf('a'), undefined)
})
