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
    snapshotOf: id => snapshots[id],
    errorOf: id => errors[id],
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

test('warms enabled accounts whose 5-hour reset time is unknown, excluding quota communication errors', async () => {
  const accounts = [
    { id: 'a', name: 'A', enabled: true, credentialRef: 'A' },
    { id: 'b', name: 'B', enabled: true, credentialRef: 'B' },
    { id: 'c', name: 'C', enabled: true, credentialRef: 'C' },
  ]
  const unknownSession = (weeklyReset = now + 3 * 86_400_000) => ({
    level: 'pro',
    fetchedAt: now - 1000,
    windows: {
      session: { usedPercent: 0, remainingPercent: 100, resetAt: null },
      weekly: { usedPercent: 20, remainingPercent: 80, resetAt: weeklyReset },
    },
  })
  const snapshots = {
    a: snapshot(now + 3_600_000),
    b: unknownSession(),
    c: unknownSession(),
  }
  const errors = { c: { message: 'quota endpoint offline', at: now } }
  const quota = makeQuota(snapshots, errors)
  const requests = []
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts, warmupEnabled: true }),
    quota,
    resolveApiKey: async account => `key-${account.id}`,
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body)
      requests.push({ auth: init.headers.authorization, body })
      return new Response('{"choices":[{"message":{"content":"ok"}}]}', { status: 200, headers: { 'content-type': 'application/json' } })
    },
    now: () => now,
  })
  await engine.warmupMissingResets()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].auth, 'Bearer key-b')
  assert.equal(requests[0].body.stream, false)
  assert.equal(requests[0].body.max_tokens, 1)
  assert.equal(requests[0].body.model, 'glm-5.3-flash')
  assert.deepEqual(requests[0].body.messages, [{ role: 'user', content: 'ping' }])
  assert.equal(engine.lastWarmup.accountId, 'b')
  assert.equal(engine.lastWarmup.ok, true)
  assert.equal(engine.lastWarmup.trigger, 'unknown-reset')
  assert.deepEqual(quota.calls.success, ['b'])

  await engine.warmupMissingResets()
  assert.equal(requests.length, 1, 'stale quota data must not trigger another warm-up while awaiting reset')

  snapshots.b = snapshot(now + 3_600_000)
  await engine.warmupMissingResets()
  assert.equal(requests.length, 1, 'the latch clears once the 5-hour reset is known')

  delete errors.c
  await engine.warmupMissingResets()
  assert.equal(requests.length, 2, 'clearing the quota communication error allows the unknown-reset account to warm')
  assert.equal(requests[1].auth, 'Bearer key-c')
})

test('warm-up is disabled by default and real usage suppresses duplicate warm-up while quota data is stale', async () => {
  const accounts = [{ id: 'a', name: 'A', enabled: true, credentialRef: 'A' }]
  const unknownSession = () => ({
    level: 'pro',
    fetchedAt: now - 1000,
    windows: {
      session: { usedPercent: 0, remainingPercent: 100, resetAt: null },
      weekly: { usedPercent: 20, remainingPercent: 80, resetAt: now + 86_400_000 },
    },
  })
  const snapshots = { a: unknownSession() }
  const quota = makeQuota(snapshots)
  const requests = []
  let warmupEnabled = false
  const engine = new ZaiPlanEngine({
    getConfig: () => ({ region: 'cn', accounts, warmupEnabled }),
    quota,
    resolveApiKey: async () => 'key-a',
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
  assert.equal(requests.length, 1)
  assert.equal(engine.lastWarmup, null)

  warmupEnabled = true
  await engine.warmupMissingResets()
  assert.equal(requests.length, 1, 'a real call already produces usage; stale unknown reset must not add a probe')

  snapshots.a = snapshot(now + 3_600_000)
  await engine.warmupMissingResets()
  assert.equal(requests.length, 1)

  snapshots.a = unknownSession()
  await engine.warmupMissingResets()
  assert.equal(requests.length, 2, 'a later unknown-reset episode is warmed again after the latch was cleared')
  assert.equal(requests[1].body.stream, false)
  assert.equal(engine.lastWarmup.accountId, 'a')
  assert.equal(engine.lastWarmup.ok, true)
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
