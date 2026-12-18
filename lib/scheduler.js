/** Quota-aware account ordering shared by the adapter and the UI state. */

const FULL = 99.999
const UNKNOWN_RESET_GRACE_MS = 10 * 60 * 1000

const STATUS_RANK = Object.freeze({
  ready: 0,
  unknown: 1,
  cooldown: 2,
  exhausted: 3,
  unconfigured: 4,
  disabled: 5,
})

function read(mapOrObject, key) {
  if (mapOrObject instanceof Map) return mapOrObject.get(key)
  if (mapOrObject && typeof mapOrObject === 'object') return mapOrObject[key]
  return undefined
}

function finiteOr(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function cooldownUntilOf(entry) {
  if (typeof entry === 'number') return entry
  const number = Number(entry?.until)
  return Number.isFinite(number) ? number : 0
}

/**
 * Rank every account for display and for request dispatch.
 *
 * Scheduling rule:
 *  - An account pinned through a temporary manual priority goes first among
 *    usable accounts until its pin expires.
 *  - Ready accounts (has quota data, neither 5h nor weekly exhausted) go next,
 *    ordered by the earliest upcoming WEEKLY quota reset. If two accounts have
 *    the same weekly reset (or both are unknown), the one with more remaining
 *    quota wins, then configured order.
 *  - Accounts whose quota could not be read are still eligible, after known
 *    ready accounts, so a quota endpoint outage does not stop model calls.
 *  - Cooling-down accounts then exhausted accounts; all of them are displayed
 *    with their recovery time.
 *  - Disabled and unconfigured accounts are last and never dispatched.
 */
export function planAccounts({ accounts, snapshots, errors, cooldowns, configured, priorities, now }) {
  const rows = accounts.map((account, index) => {
    const snapshot = read(snapshots, account.id)
    const error = read(errors, account.id)
    const cooldownUntil = cooldownUntilOf(read(cooldowns, account.id))
    const priorityEntry = read(priorities, account.id)
    const priorityUntilRaw = typeof priorityEntry === 'number' ? priorityEntry : Number(priorityEntry?.until)
    const priorityUntil = Number.isFinite(priorityUntilRaw) && priorityUntilRaw > now ? priorityUntilRaw : null
    const isConfigured = configured === undefined ? true : Boolean(read(configured, account.id))
    const windows = snapshot?.windows ?? {}
    const exhaustedWindows = []
    let nextResetAt = Infinity
    let weeklyResetAt = null
    let remainingScore = 100
    let hasRelevantWindow = false

    for (const key of ['session', 'weekly']) {
      const window = windows[key]
      if (!window) continue
      hasRelevantWindow = true
      const resetAt = Number.isFinite(Number(window.resetAt)) && Number(window.resetAt) > 0 ? Number(window.resetAt) : null
      const futureReset = resetAt !== null && resetAt > now ? resetAt : null
      if (futureReset !== null) {
        nextResetAt = Math.min(nextResetAt, futureReset)
        if (key === 'weekly') weeklyResetAt = futureReset
      }
      const usedPercent = finiteOr(window.usedPercent, 0)
      const remainingPercent = finiteOr(window.remainingPercent, Math.max(0, 100 - usedPercent))
      remainingScore = Math.min(remainingScore, remainingPercent)
      if (usedPercent >= FULL) {
        if (resetAt !== null) {
          // A known reset time in the past means the window has refreshed.
          if (resetAt > now) exhaustedWindows.push({ key, until: resetAt })
        } else {
          const until = (Number.isFinite(Number(snapshot?.fetchedAt))
            ? Number(snapshot.fetchedAt)
            : now) + UNKNOWN_RESET_GRACE_MS
          if (until > now) exhaustedWindows.push({ key, until })
        }
      }
    }

    const recoveryAt = exhaustedWindows.length
      ? Math.max(...exhaustedWindows.map(window => window.until))
      : null
    let status
    if (account.enabled === false) status = 'disabled'
    else if (!isConfigured) status = 'unconfigured'
    else if (cooldownUntil > now) status = 'cooldown'
    else if (exhaustedWindows.length > 0) status = 'exhausted'
    else if (!snapshot || !hasRelevantWindow) status = 'unknown'
    else status = 'ready'

    return {
      id: account.id,
      name: account.name,
      status,
      eligible: status === 'ready' || status === 'unknown',
      index,
      nextResetAt: Number.isFinite(nextResetAt) ? nextResetAt : null,
      weeklyResetAt,
      recoveryAt,
      cooldownUntil: cooldownUntil > now ? cooldownUntil : null,
      priorityUntil,
      remainingScore,
      hasQuotaData: Boolean(snapshot && hasRelevantWindow),
      quotaError: error?.message ?? null,
    }
  })

  rows.sort((a, b) => {
    const aPinned = a.eligible && a.priorityUntil !== null
    const bPinned = b.eligible && b.priorityUntil !== null
    if (aPinned !== bPinned) return aPinned ? -1 : 1
    const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status]
    if (rank !== 0) return rank
    if (a.status === 'ready') {
      // Primary ordering is the weekly quota deadline: use expiring weekly
      // quota before it resets. The 5-hour reset time is intentionally not
      // part of this comparison.
      const aReset = a.weeklyResetAt ?? Number.POSITIVE_INFINITY
      const bReset = b.weeklyResetAt ?? Number.POSITIVE_INFINITY
      if (aReset !== bReset) return aReset - bReset
      if (a.remainingScore !== b.remainingScore) return b.remainingScore - a.remainingScore
    } else if (a.status === 'cooldown') {
      const byCooldown = (a.cooldownUntil ?? 0) - (b.cooldownUntil ?? 0)
      if (byCooldown !== 0) return byCooldown
    } else if (a.status === 'exhausted') {
      const aRecover = a.recoveryAt ?? Number.POSITIVE_INFINITY
      const bRecover = b.recoveryAt ?? Number.POSITIVE_INFINITY
      if (aRecover !== bRecover) return aRecover - bRecover
    }
    return a.index - b.index
  })

  return rows.map((row, position) => ({ ...row, order: position + 1, preferred: position === 0 && row.eligible }))
}

/**
 * Build the ordered account ids for one model call. Normally only eligible
 * (ready/unknown) accounts are used. If all accounts are cooling down or show
 * 100% usage, the nearest-recovering account is tried once as a last resort so
 * a stale quota snapshot cannot block a request forever.
 */
export function pickRequestCandidates(plan) {
  const eligible = plan.filter(row => row.eligible).map(row => row.id)
  if (eligible.length > 0) return eligible
  const fallback = plan.find(row => row.status === 'cooldown' || row.status === 'exhausted')
  return fallback ? [fallback.id] : []
}

export function preferredAccount(plan) {
  return plan.find(row => row.eligible) ?? null
}

export function displayAccount(plan) {
  return preferredAccount(plan)
    ?? plan.find(row => row.status === 'cooldown' || row.status === 'exhausted')
    ?? plan[0]
    ?? null
}

export const SCHEDULER_CONSTANTS = Object.freeze({ FULL, UNKNOWN_RESET_GRACE_MS })
