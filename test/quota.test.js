import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeUsedPercent, describeQuotaError, fetchQuota, normalizeResetAt, parseQuotaPayload,
} from '../lib/quota.js'

test('parses standard BigModel quota payload', () => {
  const payload = {
    code: 200,
    success: true,
    data: {
      level: 'pro',
      limits: [
        { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 12.5, nextResetTime: 1787600000123 },
        { type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 44, nextResetTime: 1788000000000 },
        { type: 'TIME_LIMIT', unit: 5, number: 1, usage: 100, currentValue: 30, remaining: 70, percentage: 30, nextResetTime: 1788000000000, usageDetails: [{ modelCode: 'search-prime', usage: 5 }, { modelCode: 'web-reader', usage: 25 }] },
      ],
    },
  }
  const parsed = parseQuotaPayload(payload)
  assert.equal(parsed.level, 'pro')
  assert.equal(parsed.planVersion, 'v2')
  assert.equal(parsed.windows.session.usedPercent, 12.5)
  assert.equal(parsed.windows.session.resetAt, 1787600000123)
  assert.equal(parsed.windows.weekly.usedPercent, 44)
  assert.equal(parsed.windows.weekly.resetAt, 1788000000000)
  assert.equal(parsed.windows.tools.usedPercent, 30)
  assert.equal(parsed.windows.tools.limit, 100)
  assert.equal(parsed.windows.tools.remaining, 70)
  assert.deepEqual(parsed.windows.tools.details, [{ modelCode: 'search-prime', usage: 5 }, { modelCode: 'web-reader', usage: 25 }])
})

test('supports CREDIT_LIMIT, array data, numeric strings, and derived percentages', () => {
  const payload = {
    success: true,
    data: [
      { type: 'CREDIT_LIMIT', unit: '3', number: '5', usage: '2000', currentValue: '500', nextResetTime: '1787600000' },
      { type: 'CREDIT_LIMIT', unit: 6, number: 1, currentValue: 25, remaining: 75, nextResetTime: 1788000000000 },
    ],
  }
  const parsed = parseQuotaPayload(payload)
  assert.equal(parsed.planVersion, 'v3')
  assert.equal(parsed.windows.session.usedPercent, 25)
  assert.equal(parsed.windows.session.resetAt, 1787600000000)
  assert.equal(parsed.windows.weekly.usedPercent, 25)
  assert.equal(parsed.windows.weekly.resetAt, 1788000000000)
})

test('reports V3 when both credit and token windows are present', () => {
  const parsed = parseQuotaPayload({
    success: true,
    data: { limits: [
      { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 10, nextResetTime: 1787600000000 },
      { type: 'CREDIT_LIMIT', unit: 6, number: 1, percentage: 20, nextResetTime: 1788000000000 },
    ] },
  })
  assert.equal(parsed.planVersion, 'v3')
})

test('hides unrecognized and duplicate windows and rejects a payload without token windows', () => {
  const parsed = parseQuotaPayload({
    success: true,
    data: { limits: [
      { type: 'TOKENS_LIMIT', unit: 5, number: 1, percentage: 99 },
      { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 20 },
      { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 80 },
    ] },
  })
  assert.deepEqual(Object.keys(parsed.windows), ['session'])
  assert.equal(parsed.windows.session.usedPercent, 20)
  assert.throws(() => parseQuotaPayload({ success: true, data: { limits: [{ type: 'TIME_LIMIT', unit: 5, number: 1, percentage: 10 }] } }), /未查询到/)
})

test('normalizes timestamps, percentages, and API errors', () => {
  assert.equal(normalizeResetAt(1787600000), 1787600000000)
  assert.equal(normalizeResetAt(1787600000123), 1787600000123)
  assert.equal(normalizeResetAt('2026-12-18T12:00:00Z'), Date.parse('2026-12-18T12:00:00Z'))
  assert.equal(normalizeResetAt(null), null)
  assert.equal(computeUsedPercent({ percentage: '12.5' }), 12.5)
  assert.equal(computeUsedPercent({ remaining: 70, usage: 100 }), 30)
  assert.equal(computeUsedPercent({ currentValue: 10, remaining: 90 }), 10)
  assert.equal(computeUsedPercent({}), undefined)
  assert.throws(() => parseQuotaPayload({ success: false, msg: '当前用户不存在 coding plan' }), /当前用户不存在/)
  assert.throws(() => parseQuotaPayload({ code: 401, msg: '未授权' }), /未授权/)
  assert.throws(() => parseQuotaPayload({ code: 200, data: null }), /data\.limits/)
})

test('fetchQuota sends raw Authorization without Bearer and returns parsed data', async () => {
  let seen
  const fetchImpl = async (url, init) => {
    seen = { url, init }
    return new Response(JSON.stringify({
      success: true,
      data: { level: 'max', limits: [{ type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 7, nextResetTime: 1787600000000 }] },
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const result = await fetchQuota({ apiKey: 'id.secret', region: 'cn', fetchImpl, headers: { 'user-agent': 'test-agent' } })
  assert.equal(seen.url, 'https://open.bigmodel.cn/api/monitor/usage/quota/limit')
  assert.equal(seen.init.headers.authorization, 'id.secret')
  assert.equal(seen.init.headers['user-agent'], 'test-agent')
  assert.equal(result.level, 'max')
  assert.equal(result.windows.session.usedPercent, 7)
})

test('fetchQuota reports HTTP errors without losing the API message', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ error: { message: 'invalid api key' } }), { status: 401 })
  await assert.rejects(() => fetchQuota({ apiKey: 'bad', fetchImpl }), /HTTP 401.*invalid api key/)
  assert.match(describeQuotaError(new Error('fetch failed')), /无法连接/)
})
