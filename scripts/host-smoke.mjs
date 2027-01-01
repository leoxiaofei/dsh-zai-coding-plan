/**
 * Runs the Host half against a real Cordis Context with in-memory service stubs.
 * Run with the DSH Electron runtime so app.asar package resolution works:
 *   $env:ELECTRON_RUN_AS_NODE = '1'
 *   & $env:DSH_NODE_EXECUTABLE scripts/host-smoke.mjs
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { DEFAULT_MODELS } from '../lib/models.js'

const require = createRequire(import.meta.url)
const anchor = process.env.DSH_INSTALL_DIR
assert.ok(anchor, 'DSH_INSTALL_DIR is required for this smoke test')
const cordis = await import(pathToFileURL(require.resolve('@deepseek-ai/cordis', { paths: [anchor] })).href)
const plugin = await import(new URL('../index.js', import.meta.url).href)

const ctx = new cordis.Context()
ctx.fiber.entry = { options: { id: 'include:zai-coding-plan' } }
// Simulate the owner principal that Typert Gateway attaches to Remote calls.
ctx.provide('invocation', { peer: { principal: { kind: 'owner' } } })
let modelCatalogEvents = 0
ctx.on('llm/models-updated', () => { modelCatalogEvents++ })

let configState = {
  region: 'cn',
  refreshSeconds: 60,
  accounts: [],
  maxRequestImages: 20,
  maxRequestImageMegabytes: 20,
  warmupEnabled: false,
  warmupThresholdPercent: 10,
  warmupCooldownMinutes: 60,
  // Simulate a catalog saved by the previous release (single text modality).
  modelCatalogVersion: 1,
  models: DEFAULT_MODELS.map(model => ({ ...model, inputModalities: ['text'] })),
}
const live = {
  region: { get: () => configState.region },
  refreshSeconds: { get: () => configState.refreshSeconds },
  accounts: { get: () => configState.accounts },
  models: { get: () => configState.models },
  modelCatalogVersion: { get: () => configState.modelCatalogVersion },
  maxRequestImages: { get: () => configState.maxRequestImages },
  maxRequestImageMegabytes: { get: () => configState.maxRequestImageMegabytes },
  warmupEnabled: { get: () => configState.warmupEnabled },
  warmupThresholdPercent: { get: () => configState.warmupThresholdPercent },
  warmupCooldownMinutes: { get: () => configState.warmupCooldownMinutes },
}
const secrets = new Map()
let adapterRegistration
let typertRegistration

ctx.provide('llm', {
  registerAdapter(providers, adapter) {
    adapterRegistration = { providers, adapter }
    return () => {}
  },
})
ctx.provide('credentials', {
  async resolve(ref) {
    return secrets.has(String(ref)) ? { value: secrets.get(String(ref)), source: 'file' } : undefined
  },
  async describe(ref) {
    return { configured: secrets.has(String(ref)), writable: true }
  },
  async set(ref, value) {
    secrets.set(String(ref), value)
  },
  async unset(ref) {
    secrets.delete(String(ref))
  },
})
ctx.provide('configEditor', {
  async edit(entry, change) {
    assert.equal(entry, ctx.fiber.entry)
    const next = change({
      ...configState,
      accounts: [...configState.accounts],
      models: configState.models.map(model => ({ ...model, inputModalities: [...model.inputModalities] })),
    })
    configState = {
      region: next.region,
      refreshSeconds: next.refreshSeconds,
      accounts: [...(next.accounts ?? [])],
      models: (next.models ?? []).map(model => ({ ...model, inputModalities: [...(model.inputModalities ?? ['text'])] })),
      modelCatalogVersion: next.modelCatalogVersion,
      maxRequestImages: next.maxRequestImages ?? configState.maxRequestImages,
      maxRequestImageMegabytes: next.maxRequestImageMegabytes ?? configState.maxRequestImageMegabytes,
      warmupEnabled: next.warmupEnabled ?? configState.warmupEnabled,
      warmupThresholdPercent: next.warmupThresholdPercent ?? configState.warmupThresholdPercent,
      warmupCooldownMinutes: next.warmupCooldownMinutes ?? configState.warmupCooldownMinutes,
    }
  },
})
ctx.provide('typert', {
  register(contribution) {
    typertRegistration = contribution
    return () => {}
  },
})

const quotaState = {
  '11111111.secret1': { level: 'pro', credit: true, sessionResetIn: 4 * 3_600_000, sessionPct: 10, weeklyResetIn: 6 * 86_400_000, weeklyPct: 20 },
  '22222222.secret2': { level: 'max', sessionResetIn: 3_600_000, sessionPct: 40, weeklyResetIn: 1 * 86_400_000, weeklyPct: 50 },
  '33333333.secret3': { level: 'lite', sessionResetIn: 2 * 3_600_000, sessionPct: 5, weeklyResetIn: 2 * 86_400_000, weeklyPct: 8 },
}
const quotaRequests = []
const chatRequests = []
globalThis.fetch = async (url, init) => {
  const target = String(url)
  if (target.endsWith('/chat/completions')) {
    chatRequests.push({ url: target, auth: init.headers.authorization, body: JSON.parse(init.body) })
    return new Response([
      'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":1,"total_tokens":4}}',
      '',
      'data: [DONE]',
      '',
    ].join('\n'), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
  const apiKey = init.headers.authorization
  quotaRequests.push({ url: target, auth: apiKey })
  const fixture = quotaState[apiKey]
  if (!fixture) return new Response(JSON.stringify({ error: { message: 'invalid api key' } }), { status: 401 })
  const now = Date.now()
  const data = {
    level: fixture.level,
    limits: [
      { type: fixture.credit ? 'CREDIT_LIMIT' : 'TOKENS_LIMIT', unit: 3, number: 5, percentage: fixture.sessionPct, nextResetTime: now + fixture.sessionResetIn },
      { type: fixture.credit ? 'CREDIT_LIMIT' : 'TOKENS_LIMIT', unit: 6, number: 1, percentage: fixture.weeklyPct, nextResetTime: now + fixture.weeklyResetIn },
    ],
  }
  return new Response(JSON.stringify({ success: true, code: 200, data }), { status: 200, headers: { 'content-type': 'application/json' } })
}

plugin.apply(ctx, live)
await new Promise(resolve => setTimeout(resolve, 20))

const service = ctx.get('zaiCodingPlan')
assert.ok(service?.options?.readState && service?.options?.execute, 'service registered')
assert.equal(service.typertRemote.namespace, 'zaiCodingPlan')
assert.equal(service.typertRemote.serviceKey, 'zaiCodingPlan')
assert.equal(typertRegistration.package, 'dsh-zai-coding-plan')
assert.equal(typertRegistration.invocations.length, 2)
assert.deepEqual(adapterRegistration.providers, ['zai-coding-plan'])
const adapter = adapterRegistration.adapter

const models = await adapter.listModels('zai-coding-plan')
assert.deepEqual(models.map(model => model.id), ['glm-5.4', 'glm-5.3', 'glm-5.3-flash'])
assert.equal(adapter.providerInfo('zai-coding-plan').name, '智谱 Coding Plan')
const info = await adapter.resolveModel('zai-coding-plan', 'glm-5.4')
assert.equal(info.context.contextWindow, 1000000)
assert.deepEqual(info.inputModalities, ['text', 'image'])
assert.deepEqual(info.reasoning.efforts.map(effort => effort.id), ['low', 'high', 'max'])
await assert.rejects(() => adapter.resolveModel('zai-coding-plan', 'not-a-model'), /不提供模型/)

// Model catalog is editable and immediately visible to the adapter.
const initialModels = await service.read()
assert.equal(initialModels.models.length, 3)
assert.equal(initialModels.maxRequestImages, 20)
assert.equal(initialModels.maxRequestImageMegabytes, 20)
assert.equal(initialModels.warmupEnabled, false)
assert.equal(initialModels.warmupThresholdPercent, 10)
assert.equal(initialModels.warmupCooldownMinutes, 60)
assert.equal(initialModels.warmupLast, null)
assert.equal(initialModels.models.find(model => model.id === 'glm-5.4').contextWindow, 1000000)
assert.deepEqual(initialModels.models.find(model => model.id === 'glm-5.4').inputModalities, ['text', 'image'])
assert.deepEqual(initialModels.models.find(model => model.id === 'glm-5.3').inputModalities, ['text'])
assert.deepEqual(initialModels.models.find(model => model.id === 'glm-5.3-flash').inputModalities, ['text', 'image'])
const addedModel = await service.execute({
  kind: 'add-model', id: 'glm-custom', name: 'Custom GLM', description: 'test model',
  contextWindow: 2000000, maxTokens: 64000, inputModalities: ['text', 'image'],
})
assert.equal(addedModel.success, true)
const afterAddModel = await service.read()
assert.equal(afterAddModel.models.length, 4)
assert.equal(afterAddModel.models.find(model => model.id === 'glm-custom').contextWindow, 2000000)
assert.equal(configState.modelCatalogVersion, 2, 'first catalog edit persists the migrated defaults')
assert.deepEqual(await adapter.listModels('zai-coding-plan').then(models => models.map(model => model.id)), ['glm-5.4', 'glm-5.3', 'glm-5.3-flash', 'glm-custom'])
const customInfo = await adapter.resolveModel('zai-coding-plan', 'glm-custom')
assert.equal(customInfo.context.contextWindow, 2000000)
assert.equal(customInfo.defaultMaxTokens, 64000)
assert.deepEqual(customInfo.inputModalities, ['text', 'image'])
assert.equal((await service.execute({
  kind: 'update-model', id: 'glm-custom', name: 'Custom GLM 2', description: '',
  contextWindow: 1500000, maxTokens: 32000, inputModalities: ['text'],
})).success, true)
const customInfo2 = await adapter.resolveModel('zai-coding-plan', 'glm-custom')
assert.equal(customInfo2.context.contextWindow, 1500000)
assert.equal(customInfo2.defaultMaxTokens, 32000)
assert.deepEqual(customInfo2.inputModalities, ['text'])
assert.equal((await service.execute({ kind: 'remove-model', id: 'glm-custom' })).success, true)
assert.equal((await service.read()).models.length, 3)
assert.equal(modelCatalogEvents, 3, 'model catalog edits notify the selector')
assert.equal((await service.execute({ kind: 'add-model', id: 'glm-5.4', name: 'Dup', contextWindow: 1000000, maxTokens: 128000, inputModalities: ['text'] })).success, false)
assert.equal((await service.execute({ kind: 'add-model', id: 'glm-zero', name: 'Zero', contextWindow: 0, maxTokens: 1, inputModalities: ['text'] })).success, false)
assert.equal((await service.execute({ kind: 'add-model', id: 'glm-frac', name: 'Frac', contextWindow: 1000000.5, maxTokens: 1, inputModalities: ['text'] })).success, false)

const empty = await service.read()
assert.equal(empty.accounts.length, 0)
assert.equal(empty.preferredAccountId, null)
assert.equal(empty.canWrite, true)

const invalid = await service.execute({ kind: 'add-account', name: 'Bad', apiKey: 'Bearer abc' })
assert.equal(invalid.success, false)
assert.match(invalid.error, /Bearer/)

const addedA = await service.execute({ kind: 'add-account', name: '主力号', apiKey: '11111111.secret1' })
assert.equal(addedA.success, true)
const addedB = await service.execute({ kind: 'add-account', name: '备用号', apiKey: '22222222.secret2' })
assert.equal(addedB.success, true)
assert.equal(configState.accounts.length, 2)
assert.ok([...secrets.values()].includes('11111111.secret1'))
assert.ok([...secrets.values()].includes('22222222.secret2'))
assert.ok(!JSON.stringify(configState).includes('11111111.secret1'), 'API keys must never enter plugin config')

const firstState = await service.read()
assert.equal(firstState.accounts.length, 2)
assert.equal(firstState.preferredAccountId, addedB.accountId, 'earliest reset account wins')
assert.equal(firstState.accounts[0].id, addedB.accountId)
assert.equal(firstState.accounts[0].quota.level, 'max')
assert.equal(firstState.accounts[0].quota.planVersion, 'v2')
assert.equal(firstState.accounts.find(account => account.id === addedA.accountId).quota.planVersion, 'v3')
assert.equal(firstState.accounts[0].quota.windows.session.usedPercent, 40)
assert.ok(firstState.accounts[0].planStatus === 'ready')
assert.ok(firstState.accounts[1].order === 2)
const serializedState = JSON.stringify(firstState)
assert.ok(!serializedState.includes('secret1') && !serializedState.includes('secret2'))
assert.ok(!serializedState.includes('credentialRef') && !serializedState.includes('DSH_ZAI_CODING_PLAN_'))
assert.equal(quotaRequests.length, 2)
assert.ok(quotaRequests.some(item => item.url === 'https://open.bigmodel.cn/api/monitor/usage/quota/limit'))
assert.ok(quotaRequests.some(item => item.auth === '11111111.secret1'), 'quota auth uses raw key without Bearer')

// Temporary manual priority outranks automatic reset-time ordering until cleared.
const pinned = await service.execute({ kind: 'set-account-priority', id: addedA.accountId, minutes: 30 })
assert.equal(pinned.success, true)
const pinnedState = await service.read()
assert.equal(pinnedState.preferredAccountId, addedA.accountId)
assert.equal(pinnedState.accounts[0].id, addedA.accountId)
assert.equal(pinnedState.accounts[0].manualPriority, true)
assert.ok(pinnedState.accounts[0].manualPriorityUntil > pinnedState.serverTime)
const cleared = await service.execute({ kind: 'clear-account-priority', id: addedA.accountId })
assert.equal(cleared.success, true)
assert.equal((await service.read()).preferredAccountId, addedB.accountId)
assert.equal((await service.execute({ kind: 'set-account-priority', id: addedA.accountId, minutes: 2 })).success, false)

// Exercise the real adapter stream path and verify scheduled account + request format.
const chunks = []
for await (const chunk of adapter.stream({
  provider: 'zai-coding-plan', model: 'glm-5.4', reasoningEffort: 'high',
  messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
})) chunks.push(chunk)
assert.equal(chunks.at(-1).type, 'finish')
assert.deepEqual(chunks.at(-1).reason, { kind: 'stop' })
assert.equal(chatRequests.length, 1)
assert.equal(chatRequests[0].auth, 'Bearer 22222222.secret2')
assert.equal(chatRequests[0].url, 'https://open.bigmodel.cn/api/coding/paas/v4/chat/completions')
assert.equal(chatRequests[0].body.model, 'glm-5.4')
assert.equal(chatRequests[0].body.reasoning_effort, 'high')
assert.deepEqual(chatRequests[0].body.thinking, { type: 'enabled', clear_thinking: false })

// Rename + replace key; check rollback-free success.
const updated = await service.execute({ kind: 'update-account', id: addedB.accountId, name: '备用号已更新', apiKey: '33333333.secret3' })
assert.equal(updated.success, true)
assert.equal(configState.accounts.find(account => account.id === addedB.accountId).name, '备用号已更新')
assert.ok([...secrets.values()].includes('33333333.secret3'))
assert.ok(![...secrets.values()].includes('22222222.secret2'))

// Disable the preferred account: scheduling falls back to the first account.
const disabled = await service.execute({ kind: 'set-account-enabled', id: addedB.accountId, enabled: false })
assert.equal(disabled.success, true)
const afterDisable = await service.read()
assert.equal(afterDisable.preferredAccountId, addedA.accountId)
assert.equal(afterDisable.accounts.find(account => account.id === addedB.accountId).planStatus, 'disabled')

// Region switch invalidates quota and uses the Z.ai endpoint on the next refresh.
const regionChanged = await service.execute({ kind: 'set-region', region: 'global' })
assert.equal(regionChanged.success, true)
quotaRequests.length = 0
const afterRegion = await service.read()
assert.equal(afterRegion.region, 'global')
assert.ok(quotaRequests.some(item => item.url === 'https://api.z.ai/api/monitor/usage/quota/limit'))
assert.ok(quotaRequests.length >= 1)

// Refresh interval + remove flow.
assert.equal((await service.execute({ kind: 'set-refresh-seconds', seconds: 120 })).success, true)
assert.equal(configState.refreshSeconds, 120)
const removed = await service.execute({ kind: 'remove-account', id: addedA.accountId })
assert.equal(removed.success, true)
assert.equal(configState.accounts.length, 1)
assert.ok(![...secrets.values()].includes('11111111.secret1'))
assert.equal((await service.execute({ kind: 'remove-account', id: 'missing' })).success, false)

// Request image budget and warm-up settings are validated and persisted.
assert.equal((await service.execute({ kind: 'set-image-limits', maxImages: 12, maxMegabytes: 30 })).success, true)
assert.equal(configState.maxRequestImages, 12)
assert.equal(configState.maxRequestImageMegabytes, 30)
assert.equal((await service.read()).maxRequestImages, 12)
assert.equal((await service.execute({ kind: 'set-image-limits', maxImages: 0, maxMegabytes: 30 })).success, false)
assert.equal((await service.execute({ kind: 'set-warmup-config', enabled: true, thresholdPercent: 20, cooldownMinutes: 30 })).success, true)
assert.equal(configState.warmupEnabled, true)
assert.equal(configState.warmupThresholdPercent, 20)
assert.equal(configState.warmupCooldownMinutes, 30)
const warmState = await service.read()
assert.equal(warmState.warmupEnabled, true)
assert.equal(warmState.warmupThresholdPercent, 20)
assert.equal(warmState.warmupCooldownMinutes, 30)
assert.equal((await service.execute({ kind: 'set-warmup-config', enabled: true, thresholdPercent: 101, cooldownMinutes: 30 })).success, false)

console.log('host smoke test passed: adapter, quota refresh, scheduling, config, credentials, commands, region switch, image limits, warm-up')
