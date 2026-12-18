/** Normalize BigModel / Z.ai Coding Plan quota responses. */

import { PACKAGE_NAME, PROVIDER_ID, normalizeRegion, quotaLimitURL } from './models.js'

export class QuotaPayloadError extends Error {
  constructor(message) {
    super(message)
    this.name = 'QuotaPayloadError'
  }
}

export class QuotaHttpError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'QuotaHttpError'
    this.status = status
  }
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string' && value.trim() !== '') {
    const number = Number(value.trim())
    return Number.isFinite(number) ? number : undefined
  }
  return undefined
}

function roundPercent(value) {
  return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100
}

export function normalizeResetAt(value) {
  if (typeof value === 'string' && /[-:T]/.test(value)) {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  }
  const number = toNumber(value)
  if (number === undefined || number <= 0) return null
  const ms = number < 1_000_000_000_000 ? number * 1000 : number
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms) : null
}

export function computeUsedPercent(limit) {
  const percentage = toNumber(limit?.percentage)
  if (percentage !== undefined) return roundPercent(percentage)
  const usage = toNumber(limit?.usage)
  const current = toNumber(limit?.currentValue)
  const remaining = toNumber(limit?.remaining)
  if (current !== undefined && usage !== undefined && usage > 0) {
    return roundPercent(current / usage * 100)
  }
  if (current !== undefined && remaining !== undefined && current + remaining > 0) {
    return roundPercent(current / (current + remaining) * 100)
  }
  if (remaining !== undefined && usage !== undefined && usage > 0 && remaining <= usage) {
    return roundPercent((1 - remaining / usage) * 100)
  }
  return undefined
}

function normalizeLevel(raw) {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  return value.length > 0 ? value : null
}

function parseErrorEnvelope(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const error = raw.error
  if (error && typeof error === 'object') {
    return {
      code: typeof error.code === 'string' ? error.code : undefined,
      message: typeof error.message === 'string' ? error.message : undefined,
    }
  }
  return {
    code: typeof raw.code === 'string' ? raw.code : undefined,
    message: typeof raw.msg === 'string' ? raw.msg : typeof raw.message === 'string' ? raw.message : undefined,
  }
}

function limitLabel(limit) {
  const used = toNumber(limit.currentValue)
  const remaining = toNumber(limit.remaining)
  const total = toNumber(limit.usage)
  const details = Array.isArray(limit.usageDetails)
    ? limit.usageDetails.map(detail => ({
        modelCode: typeof detail?.modelCode === 'string' ? detail.modelCode : undefined,
        usage: toNumber(detail?.usage),
      })).filter(detail => detail.modelCode !== undefined)
    : undefined
  return {
    ...(used === undefined ? {} : { used }),
    ...(remaining === undefined ? {} : { remaining }),
    ...(total === undefined ? {} : { limit: total }),
    ...(details && details.length > 0 ? { details } : {}),
  }
}

/**
 * Parse `/api/monitor/usage/quota/limit` for BigModel or Z.ai.
 * Recognized windows are TOKENS_LIMIT / CREDIT_LIMIT with (unit 3, number 5)
 * or (unit 6, number 1), plus TIME_LIMIT (unit 5, number 1). Any other window
 * is hidden rather than guessed.
 */
export function parseQuotaPayload(raw) {
  if (!raw || typeof raw !== 'object') throw new QuotaPayloadError('额度接口返回了无法识别的数据')
  const code = toNumber(raw.code)
  if (raw.success === false || (code !== undefined && code !== 0 && code !== 200)) {
    const error = parseErrorEnvelope(raw)
    throw new QuotaPayloadError(error?.message || '额度查询失败')
  }
  let level = normalizeLevel(raw.level ?? raw.planName)
  let limits
  const data = raw.data
  if (Array.isArray(data)) {
    limits = data
  } else if (data && typeof data === 'object') {
    limits = Array.isArray(data.limits) ? data.limits : []
    level = normalizeLevel(data.level ?? data.planName ?? raw.level ?? raw.planName)
  } else if (Array.isArray(raw.limits)) {
    limits = raw.limits
  } else {
    throw new QuotaPayloadError('额度接口返回中没有 data.limits')
  }

  const windows = {}
  for (const limit of limits) {
    if (!limit || typeof limit !== 'object') continue
    const type = String(limit.type ?? '').trim().toUpperCase()
    const unit = toNumber(limit.unit)
    const number = toNumber(limit.number)
    let key
    if (type === 'TOKENS_LIMIT' || type === 'CREDIT_LIMIT') {
      if (unit === 3 && number === 5) key = 'session'
      else if (unit === 6 && number === 1) key = 'weekly'
    } else if (type === 'TIME_LIMIT' && unit === 5 && number === 1) {
      key = 'tools'
    }
    if (!key || windows[key] !== undefined) continue
    const usedPercent = computeUsedPercent(limit)
    if (usedPercent === undefined) continue
    windows[key] = {
      type,
      usedPercent,
      remainingPercent: roundPercent(100 - usedPercent),
      resetAt: normalizeResetAt(limit.nextResetTime),
      ...limitLabel(limit),
    }
  }

  if (!windows.session && !windows.weekly) {
    throw new QuotaPayloadError('未查询到 GLM Coding Plan 额度（账号可能未订阅或不是 Coding Plan Key）')
  }
  // The quota endpoint does not expose the subscription version directly.
  // Current V3 (credit-based) plans report CREDIT_LIMIT entries, while legacy
  // V2 (token-based) plans report TOKENS_LIMIT. Prefer the credit signal when
  // both are present and leave the version unknown for an unrecognized shape.
  const windowList = Object.values(windows)
  const planVersion = windowList.some(window => window.type === 'CREDIT_LIMIT')
    ? 'v3'
    : windowList.some(window => window.type === 'TOKENS_LIMIT')
      ? 'v2'
      : null
  return { level, windows, planVersion }
}

function messageFromBody(text) {
  if (typeof text !== 'string' || text.trim() === '') return ''
  try {
    const parsed = JSON.parse(text)
    const error = parseErrorEnvelope(parsed)
    if (error?.message) return error.message
  } catch {}
  return text.replace(/\s+/g, ' ').trim().slice(0, 300)
}

/**
 * Query one account's quota. The monitor endpoint expects the raw API key in
 * `Authorization` (no `Bearer` prefix).
 */
export async function fetchQuota({
  apiKey,
  region = 'cn',
  signal,
  fetchImpl = globalThis.fetch,
  headers = {},
  timeoutMs = 15_000,
  quotaURL,
}) {
  const url = quotaURL ?? quotaLimitURL(region)
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal === undefined ? timeout : AbortSignal.any([signal, timeout])
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: {
      accept: 'application/json',
      'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
      authorization: apiKey,
      ...headers,
    },
    signal: combined,
  })
  const text = await response.text()
  if (!response.ok) {
    const message = messageFromBody(text) || `HTTP ${response.status}`
    throw new QuotaHttpError(response.status, `额度查询失败（HTTP ${response.status}）：${message}`)
  }
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new QuotaPayloadError('额度接口返回了无法解析的 JSON')
  }
  return parseQuotaPayload(payload)
}

export function describeQuotaError(error) {
  if (error instanceof QuotaPayloadError || error instanceof QuotaHttpError) return error.message
  if (error && typeof error === 'object' && error.name === 'TimeoutError') return '额度查询超时，请检查网络或稍后重试'
  const message = error instanceof Error ? error.message : String(error ?? '')
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|network/i.test(message)) {
    return '无法连接智谱额度接口，请检查网络'
  }
  return message.slice(0, 300) || '额度查询失败'
}

/** Headers used for the quota request, exposed for tests and diagnostics. */
export function quotaRequestHeaders(apiKey, attribution) {
  return {
    accept: 'application/json',
    'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
    authorization: apiKey,
    ...attribution,
  }
}

export const QUOTA_META = Object.freeze({ package: PACKAGE_NAME, provider: PROVIDER_ID, normalizeRegion })
