/** In-memory quota cache with per-account error isolation and reset-aware refresh. */

import { describeQuotaError } from './quota.js'
import { DEFAULT_REFRESH_SECONDS, MAX_REFRESH_SECONDS, MIN_REFRESH_SECONDS } from './models.js'

function cloneWindows(windows) {
  if (!windows) return undefined
  return Object.fromEntries(Object.entries(windows).map(([key, value]) => [key, { ...value }]))
}

export class QuotaStore {
  constructor({ getConfig, resolveApiKey, fetchQuota, now = () => Date.now() }) {
    this.getConfig = getConfig
    this.resolveApiKey = resolveApiKey
    this.fetchQuota = fetchQuota
    this.now = now
    this.snapshots = new Map()
    this.errors = new Map()
    this.lastAttemptAt = new Map()
    this.cooldowns = new Map()
    this.region = undefined
    this.inflight = undefined
    this.dirty = false
  }

  snapshotOf(id) { return this.snapshots.get(id) }
  errorOf(id) { return this.errors.get(id) }
  cooldownOf(id) { return this.cooldowns.get(id) }
  lastAttemptOf(id) { return this.lastAttemptAt.get(id) }

  snapshotsObject() { return Object.fromEntries(this.snapshots) }
  errorsObject() { return Object.fromEntries(this.errors) }
  cooldownsObject() { return Object.fromEntries(this.cooldowns) }

  markDirty() { this.dirty = true }

  invalidate() {
    this.snapshots.clear()
    this.errors.clear()
    this.lastAttemptAt.clear()
    this.cooldowns.clear()
    this.dirty = false
  }

  forgetAccount(id) {
    this.snapshots.delete(id)
    this.errors.delete(id)
    this.lastAttemptAt.delete(id)
    this.cooldowns.delete(id)
  }

  clearCooldown(id) { this.cooldowns.delete(id) }

  noteSuccess(id) {
    this.cooldowns.delete(id)
    this.errors.delete(id)
    this.markDirty()
  }

  noteFailure(id, failure) {
    const at = this.now()
    const code = failure?.code ?? 'UNKNOWN'
    const isQuotaish = code === 'RATE_LIMIT' || code === 'QUOTA' || code === 'ACCOUNT_QUOTA' || failure?.status === 429 || failure?.status === 402
    const isAuth = code === 'AUTH' || failure?.status === 401 || failure?.status === 403
    if (!isQuotaish && !isAuth) {
      this.errors.set(id, { message: failure?.message ?? '请求失败', at })
      return
    }
    const retryAfter = Number(failure?.providerRetryAfterMs)
    let until = 0
    if (isQuotaish) {
      const snap = this.snapshots.get(id)
      const resetTimes = []
      for (const key of ['session', 'weekly']) {
        const window = snap?.windows?.[key]
        if (!window) continue
        const resetAt = Number(window.resetAt)
        const used = Number(window.usedPercent)
        if (used >= 99.999 && Number.isFinite(resetAt) && resetAt > at) resetTimes.push(resetAt)
      }
      if (resetTimes.length > 0) until = Math.max(...resetTimes)
      else until = at + (Number.isFinite(retryAfter) && retryAfter > 0 ? Math.max(1000, retryAfter) : 60_000)
    } else {
      until = at + 5 * 60_000
    }
    this.cooldowns.set(id, {
      until,
      at,
      reason: code,
      message: failure?.message ?? '请求失败',
    })
    this.errors.set(id, { message: failure?.message ?? '请求失败', at })
  }

  #due(accounts, intervalMs, now, force) {
    if (force || this.dirty) return true
    if (accounts.length === 0) return false
    for (const account of accounts) {
      const last = this.lastAttemptAt.get(account.id) ?? 0
      if (now - last >= intervalMs) return true
      const snapshot = this.snapshots.get(account.id)
      if (!snapshot) return true
      for (const window of Object.values(snapshot.windows ?? {})) {
        const resetAt = Number(window.resetAt)
        if (Number.isFinite(resetAt) && resetAt > 0 && resetAt <= now && (snapshot.fetchedAt ?? 0) < resetAt) return true
      }
    }
    return false
  }

  async ensureFresh({ force = false, signal } = {}) {
    const config = this.getConfig()
    const region = config.region === 'global' ? 'global' : 'cn'
    if (this.region !== undefined && this.region !== region) this.invalidate()
    this.region = region
    const accounts = config.accounts ?? []
    const intervalSeconds = Math.min(MAX_REFRESH_SECONDS, Math.max(MIN_REFRESH_SECONDS, Number(config.refreshSeconds) || DEFAULT_REFRESH_SECONDS))
    const now = this.now()
    if (!this.#due(accounts, intervalSeconds * 1000, now, force)) return
    if (this.inflight) {
      await this.inflight
      // A forced refresh requested while another fetch was running must still
      // observe fresh quota after that fetch settles. Non-forced callers can
      // share the result of the fetch they just awaited.
      if (!force) return
    }

    this.dirty = false
    const work = (async () => {
      const attemptAt = this.now()
      await Promise.all(accounts.map(async account => {
        this.lastAttemptAt.set(account.id, attemptAt)
        let apiKey
        try {
          apiKey = await this.resolveApiKey(account)
        } catch (error) {
          this.errors.set(account.id, { message: describeQuotaError(error), at: this.now() })
          return
        }
        if (typeof apiKey !== 'string' || apiKey.trim() === '') {
          this.errors.set(account.id, { message: '未配置 API Key', at: this.now() })
          return
        }
        try {
          const payload = await this.fetchQuota({ account, apiKey, region, signal })
          if (signal?.aborted) return
          this.snapshots.set(account.id, {
            level: payload.level ?? null,
            planVersion: payload.planVersion ?? null,
            windows: cloneWindows(payload.windows) ?? {},
            fetchedAt: this.now(),
            region,
          })
          this.errors.delete(account.id)
        } catch (error) {
          if (signal?.aborted) return
          this.errors.set(account.id, { message: describeQuotaError(error), at: this.now() })
        }
      }))
    })().finally(() => {
      if (this.inflight === work) this.inflight = undefined
    })
    this.inflight = work
    await work
  }
}
