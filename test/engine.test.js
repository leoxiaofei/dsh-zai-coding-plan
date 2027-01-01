import test from 'node:test'
import assert from 'node:assert/strict'
import { ZaiPlanEngine } from '../lib/engine.js'
import { PROVIDER_ID } from '../lib/models.js'

const now = 1_800_000_000_000

function snapshot(sessionReset, sessionPct = 10, weeklyReset = now + 7 * 86_400_000, weeklyPct = 20) {
  return {
    level: 'pro', fetchedAt: now - 1000,
    windows: {
      session: { usedPercent: sessionPct, remainingPercent: 100 - sessionPct, resetAt: sessionReset },
      weekly: { usedPercent: weeklyPct, remainingPercent: 100 - weeklyPct, resetAt: weeklyReset },
    },
  }
}

function makeQuota(snapshots = {}, errors = {}, cooldowns = {}) {
  const calls = { ensure: 0, success: [], failure: [], dirty: 0 }
  return {
    calls,
    async ensureFresh() { calls.ensure++ },
    snapshotsObject: () => snapshots,
    errorsObject: () => errors,
    cooldownsObject: () => cooldowns,
    noteSuccess: id => { calls.success.push(id); calls.dirty++ },
    noteFailure: (id, failure) => calls.failure.push({ id, failure }),
    markDirty: () => calls.dirty++,
  }
}

function sseText(content = 'ok', finish = 'stop', usage = { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 }) {
  return [
    `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish }], usage })}`,
    '',
    'data: [DONE]',
    '',
  ].join('\n')
}

function okStream(text) {
  return new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

const baseOptions = {
  provider: PROVIDER_ID, model: 'glm-5.4',
  messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
}

test('selects the account with the earliest weekly reset and uses Bearer authentication', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  const quota = makeQuota({
    a: snapshot(now + 3_600_000, 10, now + 5 * 86_400_000),
    b: snapshot(now + 5 * 3_600_000, 10, now + 1 * 86_400_000),
  })
  const seen = []
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts }),
    quota,
    resolveApiKey: async account => `key-${account.id}`,
    hooks: {
      onAttempt: account => seen.push(`attempt:${account.id}`),
      onSuccess: account => { seen.push(`success:${account.id}`); quota.noteSuccess(account.id) },
    },
    fetchImpl: async (url, init) => {
      seen.push({ url, auth: init.headers.authorization, body: JSON.parse(init.body) })
      return okStream(sseText('hi'))
    },
    headers: () => ({ 'user-agent': 'test-agent' }),
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream(baseOptions)) chunks.push(chunk)
  assert.equal(chunks.at(-1).type, 'finish')
  assert.deepEqual(chunks.at(-1).reason, { kind: 'stop' })
  const request = seen.find(item => typeof item === 'object')
  assert.equal(request.url, 'https://open.bigmodel.cn/api/coding/paas/v4/chat/completions')
  assert.equal(request.auth, 'Bearer key-b')
  assert.equal(request.body.model, 'glm-5.4')
  assert.ok(seen.includes('attempt:b'))
  assert.ok(seen.includes('success:b'))
  assert.deepEqual(quota.calls.success, ['b'])
  assert.equal(quota.calls.dirty, 1)
})

test('forwards resolved images when the configured model declares image input', async () => {
  const accounts = [{ id: 'a', name: 'A', enabled: true, credentialRef: 'A' }]
  const quota = makeQuota({ a: snapshot(now + 3_600_000) })
  const model = {
    id: 'glm-vision', name: 'GLM Vision', description: '',
    contextWindow: 1_000_000, maxTokens: 128_000,
    efforts: ['low', 'high', 'max'], defaultEffort: 'max', inputModalities: ['text', 'image'],
  }
  let body
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts }),
    getModels: () => [model],
    getAttachments: () => ({
      readImageRequest: async (ref, target) => {
        assert.equal(ref.attachmentId, 'att-1')
        assert.equal(target.maxImageBytes, 4 * 1024 * 1024)
        return { mediaType: 'image/png', data: Uint8Array.from([1, 2, 3]), bytes: 3 }
      },
    }),
    quota,
    resolveApiKey: async () => 'key-a',
    fetchImpl: async (_url, init) => {
      body = JSON.parse(init.body)
      return okStream(sseText('ok'))
    },
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream({
    ...baseOptions,
    model: 'glm-vision',
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: 'look' },
        { type: 'image', attachment: { attachmentId: 'att-1', name: 'x.png', mediaType: 'image/png', bytes: 3, width: 100, height: 100 } },
      ],
    }],
  })) chunks.push(chunk)
  assert.deepEqual(chunks.at(-1).reason, { kind: 'stop' })
  assert.equal(body.messages[0].content[1].type, 'image_url')
  assert.match(body.messages[0].content[1].image_url.url, /^data:image\/png;base64,/)
})

test('requests image offload instead of failing when the request image budget is exceeded', async () => {
  const accounts = [{ id: 'a', name: 'A', enabled: true, credentialRef: 'A' }]
  const quota = makeQuota({ a: snapshot(now + 3_600_000) })
  const model = {
    id: 'glm-vision', name: 'GLM Vision', description: '',
    contextWindow: 1_000_000, maxTokens: 128_000,
    efforts: ['low', 'high', 'max'], defaultEffort: 'max', inputModalities: ['text', 'image'],
  }
  const image = id => ({ type: 'image', attachment: { attachmentId: id, name: `${id}.png`, mediaType: 'image/png', bytes: 3, width: 100, height: 100 } })
  let fetches = 0
  let body
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts, maxRequestImages: 2, maxRequestImageMegabytes: 20 }),
    getModels: () => [model],
    getAttachments: () => ({
      readImageRequest: async () => ({ mediaType: 'image/png', data: Uint8Array.from([1, 2, 3]), bytes: 3 }),
    }),
    quota,
    resolveApiKey: async () => 'key-a',
    fetchImpl: async (_url, init) => {
      fetches++
      body = JSON.parse(init.body)
      return okStream(sseText('ok'))
    },
    now: () => now,
  })
  const messages = [{
    role: 'user',
    content: [{ type: 'text', text: 'look' }, image('one'), image('two'), image('three')],
  }]
  const first = []
  for await (const chunk of engine.stream({ ...baseOptions, model: 'glm-vision', messages })) first.push(chunk)
  assert.equal(fetches, 0)
  assert.equal(first.length, 1)
  assert.equal(first[0].type, 'finish')
  assert.equal(first[0].reason.kind, 'error')
  assert.equal(first[0].reason.failure.code, 'IMAGE_OFFLOAD_REQUIRED')
  assert.equal(first[0].reason.failure.offloadImages, 1)

  const retryMessages = [{
    role: 'user',
    content: [{ type: 'text', text: 'look' }, { ...image('one'), offloaded: true }, image('two'), image('three')],
  }]
  const retry = []
  for await (const chunk of engine.stream({ ...baseOptions, model: 'glm-vision', messages: retryMessages })) retry.push(chunk)
  assert.equal(fetches, 1)
  assert.equal(retry.at(-1).reason.kind, 'stop')
  assert.equal(body.messages[0].content.filter(part => part.type === 'image_url').length, 2)
})

test('warms the next account only after a successful call and when quota is below threshold', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  const quota = makeQuota({
    a: snapshot(now + 3_600_000, 95, now + 86_400_000, 20),
    b: snapshot(now + 3_600_000, 10, now + 3 * 86_400_000, 10),
  })
  const requests = []
  const engine = new ZaiPlanEngine({
    getConfig: () => ({
      region: 'cn', accounts,
      warmupEnabled: true, warmupThresholdPercent: 10, warmupCooldownMinutes: 60,
    }),
    quota,
    resolveApiKey: async account => `key-${account.id}`,
    hooks: { onSuccess: account => quota.noteSuccess(account.id) },
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body)
      requests.push({ auth: init.headers.authorization, body })
      if (body.stream === false) return new Response('{"choices":[{"message":{"content":"ok"}}]}', { status: 200, headers: { 'content-type': 'application/json' } })
      return okStream(sseText('hello'))
    },
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream(baseOptions)) chunks.push(chunk)
  assert.equal(chunks.at(-1).reason.kind, 'stop')
  await engine.waitForWarmup()
  assert.equal(requests.length, 2)
  assert.equal(requests[0].auth, 'Bearer key-a')
  assert.equal(requests[0].body.stream, true)
  assert.equal(requests[1].auth, 'Bearer key-b')
  assert.equal(requests[1].body.stream, false)
  assert.equal(requests[1].body.max_tokens, 1)
  assert.equal(requests[1].body.model, 'glm-5.3-flash')
  assert.deepEqual(requests[1].body.messages, [{ role: 'user', content: 'ping' }])
  assert.equal(engine.lastWarmup.accountId, 'b')
  assert.equal(engine.lastWarmup.ok, true)
  assert.equal(engine.lastWarmup.trigger, 'low-quota')
  assert.deepEqual(quota.calls.success, ['a', 'b'])

  await engine.maybeWarmupAfterSuccess('a')
  assert.equal(requests.length, 2, 'the per-account warm-up cooldown suppresses a second probe')
})

test('does not warm up when disabled or when remaining quota is above the threshold', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  const builds = () => ({
    getConfig: () => ({
      region: 'cn', accounts,
      warmupEnabled: true, warmupThresholdPercent: 1, warmupCooldownMinutes: 60,
    }),
    quota: makeQuota({
      a: snapshot(now + 3_600_000, 50, now + 86_400_000, 20),
      b: snapshot(now + 3_600_000, 10, now + 3 * 86_400_000, 10),
    }),
    resolveApiKey: async account => `key-${account.id}`,
    fetchImpl: async () => okStream(sseText('hello')),
    now: () => now,
  })
  const aboveThreshold = new ZaiPlanEngine(builds())
  for await (const _chunk of aboveThreshold.stream(baseOptions)) {}
  await aboveThreshold.waitForWarmup()
  assert.equal(aboveThreshold.lastWarmup, null)

  const disabledOptions = builds()
  disabledOptions.getConfig = () => ({
    region: 'cn', accounts,
    warmupEnabled: false, warmupThresholdPercent: 100, warmupCooldownMinutes: 60,
  })
  const disabled = new ZaiPlanEngine(disabledOptions)
  for await (const _chunk of disabled.stream(baseOptions)) {}
  await disabled.waitForWarmup()
  assert.equal(disabled.lastWarmup, null)
})

test('fails over after HTTP 429 before output and succeeds with the next account', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  const quota = makeQuota({ a: snapshot(now + 3_600_000), b: snapshot(now + 2 * 3_600_000) })
  const auth = []
  const failed = []
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'fast' === 'x' ? 'global' : 'cn', accounts }),
    quota,
    resolveApiKey: async account => `key-${account.id}`,
    hooks: { onFailure: (account, failure) => failed.push({ account: account.id, failure }) },
    fetchImpl: async (_url, init) => {
      auth.push(init.headers.authorization)
      if (auth.length === 1) return new Response('{"error":{"message":"Too many requests"}}', { status: 429, headers: { 'retry-after': '30' } })
      return okStream(sseText('from b'))
    },
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream(baseOptions)) chunks.push(chunk)
  assert.equal(auth.length, 2)
  assert.deepEqual(auth, ['Bearer key-a', 'Bearer key-b'])
  assert.equal(chunks.filter(chunk => chunk.type === 'text-delta').map(chunk => chunk.text).join(''), 'from b')
  assert.equal(chunks.at(-1).reason.kind, 'stop')
  assert.equal(failed.length, 1)
  assert.equal(failed[0].failure.code, 'RATE_LIMIT')
  assert.equal(failed[0].failure.providerRetryAfterMs, 30_000)
})

test('fails over transparently on an SSE quota error before any output', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  const quota = makeQuota({
    a: snapshot(now + 3_600_000, 10, now + 1 * 86_400_000),
    b: snapshot(now + 2 * 3_600_000, 10, now + 3 * 86_400_000),
  })
  const auth = []
  const failed = []
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts }),
    quota,
    resolveApiKey: async account => `key-${account.id}`,
    hooks: { onFailure: (account, failure) => failed.push({ account: account.id, failure }) },
    fetchImpl: async (_url, init) => {
      auth.push(init.headers.authorization)
      if (auth.length === 1) return okStream('data: {"error":{"code":"1308","message":"已达到 5 小时的使用上限。"}}\n\n')
      return okStream(sseText('from b'))
    },
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream(baseOptions)) chunks.push(chunk)
  assert.deepEqual(auth, ['Bearer key-a', 'Bearer key-b'])
  assert.equal(chunks.filter(chunk => chunk.type === 'finish').length, 1, 'the first attempt must not surface an error finish')
  assert.equal(chunks.filter(chunk => chunk.type === 'text-delta').map(chunk => chunk.text).join(''), 'from b')
  assert.equal(chunks.at(-1).reason.kind, 'stop')
  assert.equal(failed.length, 1)
  assert.equal(failed[0].account, 'a')
  assert.equal(failed[0].failure.code, 'QUOTA')
})

test('does not fail over after output has started', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  let fetches = 0
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts }),
    quota: makeQuota({
      a: snapshot(now + 3_600_000, 10, now + 1 * 86_400_000),
      b: snapshot(now + 3_600_000, 10, now + 3 * 86_400_000),
    }),
    resolveApiKey: async account => `key-${account.id}`,
    fetchImpl: async () => {
      fetches++
      return okStream([
        'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":null}]}',
        '',
        'data: {"error":{"code":"1308","message":"已达到 5 小时的使用上限。"}}',
        '',
      ].join('\n'))
    },
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream(baseOptions)) chunks.push(chunk)
  assert.equal(fetches, 1)
  assert.equal(chunks.filter(chunk => chunk.type === 'text-delta').map(chunk => chunk.text).join(''), 'partial')
  assert.equal(chunks.at(-1).type, 'finish')
  assert.equal(chunks.at(-1).reason.kind, 'error')
  assert.equal(chunks.at(-1).reason.failure.code, 'QUOTA')
})

test('does not fail over on a non-retryable 400 request error', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  let fetches = 0
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts }),
    quota: makeQuota({ a: snapshot(now + 3_600_000), b: snapshot(now + 2 * 3_600_000) }),
    resolveApiKey: async () => 'key',
    fetchImpl: async () => { fetches++; return new Response('{"error":{"message":"bad schema"}}', { status: 400 }) },
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream(baseOptions)) chunks.push(chunk)
  assert.equal(fetches, 1)
  assert.deepEqual(chunks, [{ type: 'finish', reason: { kind: 'error', failure: { code: 'INVALID_REQUEST', message: '智谱 Coding Plan 返回 HTTP 400：bad schema', status: 400 } } }])
})

test('tries only the nearest-recovering account once when every account is exhausted', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  let fetches = 0
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts }),
    quota: makeQuota({
      a: snapshot(now + 2 * 86_400_000, 100),
      b: snapshot(now + 86_400_000, 100),
    }),
    resolveApiKey: async account => `key-${account.id}`,
    fetchImpl: async (_url, init) => {
      fetches++
      assert.equal(init.headers.authorization, 'Bearer key-b')
      return new Response('{"error":{"message":"quota exhausted"}}', { status: 429 })
    },
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream(baseOptions)) chunks.push(chunk)
  assert.equal(fetches, 1)
  assert.equal(chunks.at(-1).reason.kind, 'error')
  assert.equal(chunks.at(-1).reason.failure.code, 'QUOTA')
})

test('skips accounts without a key and reports missing credentials cleanly', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
  ]
  let fetches = 0
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts }),
    quota: makeQuota({}),
    resolveApiKey: async account => account.id === 'b' ? 'key-b' : undefined,
    fetchImpl: async () => { fetches++; return okStream(sseText('ok')) },
    now: () => now,
  })
  const chunks = []
  for await (const chunk of engine.stream(baseOptions)) chunks.push(chunk)
  assert.equal(fetches, 1)
  assert.equal(chunks.at(-1).reason.kind, 'stop')

  const noKeys = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts }),
    quota: makeQuota({}),
    resolveApiKey: async () => undefined,
    now: () => now,
  })
  const missing = []
  for await (const chunk of noKeys.stream(baseOptions)) missing.push(chunk)
  assert.equal(missing.length, 1)
  assert.equal(missing[0].reason.kind, 'error')
  assert.equal(missing[0].reason.failure.code, 'MISSING_CREDENTIAL')
})

test('global region uses Z.ai coding endpoints and unknown models fail before network', async () => {
  let url
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'global', accounts: [{ id: 'a', name: 'A', enabled: true, credentialRef: 'A' }] }),
    quota: makeQuota({}),
    resolveApiKey: async () => 'key',
    fetchImpl: async target => { url = target; return okStream(sseText('ok')) },
    now: () => now,
  })
  for await (const _chunk of engine.stream(baseOptions)) {}
  assert.equal(url, 'https://api.z.ai/api/coding/paas/v4/chat/completions')
  let count = 0
  for await (const chunk of engine.stream({ ...baseOptions, model: 'nope' })) {
    count++
    assert.equal(chunk.reason.failure.code, 'UNKNOWN_MODEL')
  }
  assert.equal(count, 1)
})
