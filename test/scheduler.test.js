import test from 'node:test'
import assert from 'node:assert/strict'
import { pickRequestCandidates, planAccounts, preferredAccount } from '../lib/scheduler.js'

const now = 1_800_000_000_000
const accounts = [
  { id: 'a', name: 'A', enabled: true },
  { id: 'b', name: 'B', enabled: true },
  { id: 'c', name: 'C', enabled: true },
]

function snapshot(sessionPct, sessionReset, weeklyPct = 10, weeklyReset = now + 7 * 86_400_000, fetchedAt = now - 1000) {
  return {
    level: 'pro', fetchedAt,
    windows: {
      session: { usedPercent: sessionPct, remainingPercent: 100 - sessionPct, resetAt: sessionReset },
      weekly: { usedPercent: weeklyPct, remainingPercent: 100 - weeklyPct, resetAt: weeklyReset },
    },
  }
}

test('ready accounts are ordered by earliest weekly quota deadline, not the 5-hour reset', () => {
  const snapshots = {
    // a resets soonest on the 5-hour window but latest on the weekly window.
    a: snapshot(5, now + 3_600_000, 10, now + 4 * 86_400_000),
    b: snapshot(90, now + 5 * 3_600_000, 90, now + 1 * 86_400_000),
    c: snapshot(20, now + 3 * 3_600_000, 20, now + 2 * 86_400_000),
  }
  const plan = planAccounts({ accounts, snapshots, configured: { a: true, b: true, c: true }, now })
  assert.deepEqual(plan.map(row => row.id), ['b', 'c', 'a'])
  assert.equal(plan[0].preferred, true)
  assert.equal(plan[0].eligible, true)
  assert.equal(plan[0].weeklyResetAt, now + 1 * 86_400_000)
  assert.equal(preferredAccount(plan).id, 'b')
})

test('ties on weekly deadline prefer more remaining quota, then configured order', () => {
  const weeklyReset = now + 2 * 86_400_000
  const plan = planAccounts({
    accounts,
    snapshots: {
      a: snapshot(40, now + 3_600_000, 20, weeklyReset),
      b: snapshot(20, now + 5 * 3_600_000, 20, weeklyReset),
      c: snapshot(20, now + 9 * 3_600_000, 20, weeklyReset),
    },
    configured: { a: true, b: true, c: true },
    now,
  })
  assert.deepEqual(plan.map(row => row.id), ['b', 'c', 'a'])
})

test('a temporary manual priority outranks automatic weekly-deadline ordering until it expires', () => {
  const snapshots = {
    a: snapshot(20, now + 3_600_000, 20, now + 3 * 86_400_000),
    b: snapshot(20, now + 4 * 3_600_000, 20, now + 4 * 86_400_000),
    c: snapshot(20, now + 2 * 3_600_000, 20, now + 1 * 86_400_000),
  }
  const plan = planAccounts({
    accounts,
    snapshots,
    configured: { a: true, b: true, c: true },
    priorities: { b: now + 30 * 60_000, c: now - 1 },
    now,
  })
  assert.deepEqual(plan.map(row => row.id), ['b', 'c', 'a'])
  assert.equal(plan[0].preferred, true)
  assert.equal(plan.find(row => row.id === 'b').priorityUntil, now + 30 * 60_000)
  assert.equal(plan.find(row => row.id === 'c').priorityUntil, null)
})

test('ready accounts without a weekly reset sort after accounts with a known weekly deadline', () => {
  const plan = planAccounts({
    accounts: [accounts[0], accounts[1]],
    snapshots: {
      a: {
        level: 'pro', fetchedAt: now - 1000,
        windows: { session: { usedPercent: 5, remainingPercent: 95, resetAt: now + 3_600_000 } },
      },
      b: snapshot(50, now + 3_600_000, 10, now + 2 * 86_400_000),
    },
    configured: { a: true, b: true },
    now,
  })
  assert.deepEqual(plan.map(row => row.id), ['b', 'a'])
  assert.equal(plan[1].weeklyResetAt, null)
})

test('manual priority applies to eligible accounts only', () => {
  const plan = planAccounts({
    accounts,
    snapshots: {
      a: snapshot(100, now + 3_600_000),
      b: snapshot(20, now + 4 * 3_600_000),
    },
    configured: { a: true, b: true, c: true },
    priorities: { a: now + 30 * 60_000, c: now + 30 * 60_000 },
    now,
  })
  assert.equal(plan[0].id, 'c', 'a pinned exhausted account does not displace ready or unknown accounts')
  assert.equal(plan.find(row => row.id === 'a').status, 'exhausted')
  assert.equal(plan.find(row => row.id === 'c').eligible, true)
})

test('exhausted windows and expired resets are handled correctly', () => {
  const plan = planAccounts({
    accounts,
    snapshots: {
      a: snapshot(100, now + 86_400_000),
      b: snapshot(10, now + 3_600_000),
      c: snapshot(100, now - 1000, 100, now - 500, now - 1000),
    },
    configured: { a: true, b: true, c: true },
    now,
  })
  assert.equal(plan.find(row => row.id === 'a').status, 'exhausted')
  assert.equal(plan.find(row => row.id === 'a').recoveryAt, now + 86_400_000)
  assert.equal(plan.find(row => row.id === 'b').status, 'ready')
  assert.equal(plan.find(row => row.id === 'c').status, 'ready')
  assert.deepEqual(pickRequestCandidates(plan), ['b', 'c'])
  assert.equal(plan.find(row => row.id === 'b').preferred, true)
})

test('a weekly exhaustion keeps the account unavailable even when the 5h window is fine', () => {
  const plan = planAccounts({
    accounts: [accounts[0]],
    snapshots: { a: snapshot(10, now + 3_600_000, 100, now + 86_400_000) },
    configured: { a: true },
    now,
  })
  assert.equal(plan[0].status, 'exhausted')
  assert.equal(plan[0].recoveryAt, now + 86_400_000)
  assert.deepEqual(pickRequestCandidates(plan), ['a'], 'the nearest-recovering account is tried once when all are exhausted')
})

test('unknown quota accounts stay eligible after known-ready accounts', () => {
  const plan = planAccounts({
    accounts,
    snapshots: { a: snapshot(20, now + 3_600_000) },
    errors: { b: { message: 'offline', at: now } },
    configured: { a: true, b: true, c: true },
    now,
  })
  assert.deepEqual(plan.map(row => row.id), ['a', 'b', 'c'])
  assert.equal(plan[1].status, 'unknown')
  assert.equal(plan[1].eligible, true)
  assert.equal(plan[1].quotaError, 'offline')
  assert.equal(plan[0].preferred, true)
  assert.deepEqual(pickRequestCandidates(plan), ['a', 'b', 'c'])
})

test('cooldown, unconfigured and disabled accounts are excluded from dispatch', () => {
  const plan = planAccounts({
    accounts: [
      { id: 'a', name: 'A', enabled: true },
      { id: 'b', name: 'B', enabled: true },
      { id: 'c', name: 'C', enabled: false },
    ],
    snapshots: { a: snapshot(10, now + 3_600_000) },
    cooldowns: { a: { until: now + 60_000, reason: 'RATE_LIMIT' } },
    configured: { a: true, b: false, c: true },
    now,
  })
  assert.deepEqual(plan.map(row => row.id), ['a', 'b', 'c'])
  assert.equal(plan[0].status, 'cooldown')
  assert.equal(plan[1].status, 'unconfigured')
  assert.equal(plan[2].status, 'disabled')
  assert.deepEqual(pickRequestCandidates(plan), ['a'], 'cooldown account is the last-resort candidate')
})

test('unknown-reset exhaustion retries after a bounded grace window', () => {
  const plan = planAccounts({
    accounts: [accounts[0]],
    snapshots: { a: { fetchedAt: now - 11 * 60_000, windows: { session: { usedPercent: 100, remainingPercent: 0, resetAt: null }, weekly: { usedPercent: 50, remainingPercent: 50, resetAt: now + 86_400_000 } } } },
    configured: { a: true },
    now,
  })
  assert.equal(plan[0].status, 'ready')
})
