/** Host half: LLM adapter, quota cache, account commands, and Remote API. */

import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  DEFAULT_REGION, DEFAULT_REFRESH_SECONDS, DISPLAY_NAME, MAX_ACCOUNTS, MAX_REFRESH_SECONDS,
  MIN_REFRESH_SECONDS, MODEL_CATALOG_VERSION, MODEL_LIMITS, DEFAULT_MODELS, MAX_MODELS, PACKAGE_NAME, PROVIDER_ID, REMOTE_NAMESPACE,
  clampRefreshSeconds, createAccountId, credentialRefForAccount, imageRequestTargetFor, normalizeModels, normalizeRegion,
  toModelDefinition,
  DEFAULT_REQUEST_IMAGE_COUNT, MIN_REQUEST_IMAGE_COUNT, MAX_REQUEST_IMAGE_COUNT,
  DEFAULT_REQUEST_IMAGE_MEGABYTES, MIN_REQUEST_IMAGE_MEGABYTES, MAX_REQUEST_IMAGE_MEGABYTES,
  DEFAULT_WARMUP_THRESHOLD_PERCENT, MIN_WARMUP_THRESHOLD_PERCENT, MAX_WARMUP_THRESHOLD_PERCENT,
  DEFAULT_WARMUP_COOLDOWN_MINUTES, MIN_WARMUP_COOLDOWN_MINUTES, MAX_WARMUP_COOLDOWN_MINUTES,
} from './lib/models.js'
import { CommandError, assertAccountLimit, assertModelLimit, parseCommand } from './lib/commands.js'
import { QuotaStore } from './lib/quota-store.js'
import { fetchQuota } from './lib/quota.js'
import { ZaiPlanEngine } from './lib/engine.js'
import { displayAccount, planAccounts, preferredAccount } from './lib/scheduler.js'

// Local-directory installations are symlinked/junctioned outside the profile's
// node_modules tree, so bare DSH package imports do not resolve from here.
// Resolve DSH's own runtime packages through the active installation anchor;
// this also shares the host's module instances (important for Cordis Services).
const runtimeRequire = createRequire(import.meta.url)
function runtimeAnchors() {
  const anchors = []
  if (process.env.DSH_INSTALL_DIR) anchors.push(process.env.DSH_INSTALL_DIR)
  if (typeof process.resourcesPath === 'string') {
    anchors.push(path.join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  }
  if (typeof process.execPath === 'string') {
    anchors.push(path.join(path.dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  }
  return [...new Set(anchors)]
}
function resolveRuntimePackage(name) {
  try {
    return pathToFileURL(runtimeRequire.resolve(name)).href
  } catch {}
  for (const anchor of runtimeAnchors()) {
    try {
      return pathToFileURL(runtimeRequire.resolve(name, { paths: [anchor] })).href
    } catch {}
  }
  throw new Error(`dsh-zai-coding-plan: 无法解析 DSH 运行时依赖 ${name}（需要 DSH 0.4.x 运行环境）`)
}

const z = (await import(resolveRuntimePackage('@deepseek-ai/schemastery'))).default
const { attributionHeaders, LlmAdapter, LlmError } = await import(resolveRuntimePackage('@deepseek-ai/dsh-llm'))
const { RemoteError, TypertRemoteService } = await import(resolveRuntimePackage('@deepseek-ai/dsh-typert-protocol'))
const { credentialRef, normalizeApiKey } = await import(resolveRuntimePackage('@deepseek-ai/dsh-credentials'))

export const name = PACKAGE_NAME
export const inject = ['llm']

const fields = {
  region: z.union([z.const('cn'), z.const('global')]).default(DEFAULT_REGION),
  refreshSeconds: z.number().min(MIN_REFRESH_SECONDS).max(MAX_REFRESH_SECONDS).step(1).default(DEFAULT_REFRESH_SECONDS),
  models: z.array(z.object({
    id: z.string().pattern(MODEL_LIMITS.idPattern).required(),
    name: z.string().max(MODEL_LIMITS.nameMax).required(),
    description: z.string().max(MODEL_LIMITS.descriptionMax).default(''),
    contextWindow: z.number().min(MODEL_LIMITS.contextMin).max(MODEL_LIMITS.contextMax).step(1).required(),
    maxTokens: z.number().min(MODEL_LIMITS.outputMin).max(MODEL_LIMITS.outputMax).step(1).required(),
    inputModalities: z.array(z.union([z.const('text'), z.const('image')])).default(['text']),
  })).min(1).max(MAX_MODELS).default(DEFAULT_MODELS),
  // Stored catalog metadata version. Missing/1 means the old catalog, whose
  // input subsets are migrated to the ZCode-derived defaults on read.
  modelCatalogVersion: z.number().min(1).max(MODEL_CATALOG_VERSION).default(1),
  maxRequestImages: z.number().min(MIN_REQUEST_IMAGE_COUNT).max(MAX_REQUEST_IMAGE_COUNT).step(1).default(DEFAULT_REQUEST_IMAGE_COUNT),
  maxRequestImageMegabytes: z.number().min(MIN_REQUEST_IMAGE_MEGABYTES).max(MAX_REQUEST_IMAGE_MEGABYTES).step(1).default(DEFAULT_REQUEST_IMAGE_MEGABYTES),
  warmupEnabled: z.boolean().default(false),
  warmupThresholdPercent: z.number().min(MIN_WARMUP_THRESHOLD_PERCENT).max(MAX_WARMUP_THRESHOLD_PERCENT).step(1).default(DEFAULT_WARMUP_THRESHOLD_PERCENT),
  warmupCooldownMinutes: z.number().min(MIN_WARMUP_COOLDOWN_MINUTES).max(MAX_WARMUP_COOLDOWN_MINUTES).step(1).default(DEFAULT_WARMUP_COOLDOWN_MINUTES),
  accounts: z.array(z.object({
    id: z.string().required(),
    name: z.string().required(),
    credentialRef: z.string().pattern(/^[A-Za-z_][A-Za-z0-9_]*$/).required(),
    enabled: z.boolean().default(true),
  })).max(MAX_ACCOUNTS).default([]),
}

export const PlainConfig = z.object(fields)
export const Config = z.object(Object.fromEntries(
  Object.entries(fields).map(([key, schema]) => [key, schema.hidden().volatile()]),
))

function readConfig(live) {
  const valueOf = key => live?.[key]?.get?.() ?? live?.[key]
  const clampInteger = (value, min, max, fallback) => {
    const number = Number(value)
    if (!Number.isFinite(number)) return fallback
    return Math.min(max, Math.max(min, Math.round(number)))
  }
  const accounts = Array.isArray(live.accounts.get()) ? live.accounts.get() : []
  const rawModelsValue = live.models?.get?.() ?? live.models
  const rawCatalogVersion = live.modelCatalogVersion?.get?.() ?? live.modelCatalogVersion
  const models = normalizeModels(rawModelsValue, {
    legacyDefaults: !(Number(rawCatalogVersion) >= MODEL_CATALOG_VERSION),
  })
  return {
    region: normalizeRegion(live.region.get()),
    refreshSeconds: clampRefreshSeconds(live.refreshSeconds.get(), DEFAULT_REFRESH_SECONDS),
    models,
    modelCatalogVersion: Number(rawCatalogVersion) >= MODEL_CATALOG_VERSION ? MODEL_CATALOG_VERSION : 1,
    maxRequestImages: clampInteger(valueOf('maxRequestImages'), MIN_REQUEST_IMAGE_COUNT, MAX_REQUEST_IMAGE_COUNT, DEFAULT_REQUEST_IMAGE_COUNT),
    maxRequestImageMegabytes: clampInteger(valueOf('maxRequestImageMegabytes'), MIN_REQUEST_IMAGE_MEGABYTES, MAX_REQUEST_IMAGE_MEGABYTES, DEFAULT_REQUEST_IMAGE_MEGABYTES),
    warmupEnabled: valueOf('warmupEnabled') === true,
    warmupThresholdPercent: clampInteger(valueOf('warmupThresholdPercent'), MIN_WARMUP_THRESHOLD_PERCENT, MAX_WARMUP_THRESHOLD_PERCENT, DEFAULT_WARMUP_THRESHOLD_PERCENT),
    warmupCooldownMinutes: clampInteger(valueOf('warmupCooldownMinutes'), MIN_WARMUP_COOLDOWN_MINUTES, MAX_WARMUP_COOLDOWN_MINUTES, DEFAULT_WARMUP_COOLDOWN_MINUTES),
    accounts: accounts.map(account => ({
      id: String(account.id),
      name: String(account.name),
      credentialRef: String(account.credentialRef),
      enabled: account.enabled !== false,
    })),
  }
}

function strictCodec(name, parse) {
  return {
    mode: 'strict',
    typeSymbol: `${PACKAGE_NAME}#${name}`,
    schema: { parse },
    create: () => ({ parse }),
    decode: parse,
  }
}

const identity = value => value
export const remoteContribution = {
  package: PACKAGE_NAME,
  descriptors: [
    {
      id: `${PACKAGE_NAME}#${REMOTE_NAMESPACE}/read`,
      service: REMOTE_NAMESPACE,
      namespace: REMOTE_NAMESPACE,
      method: 'read',
      invocation: { kind: 'direct' },
      parameters: [],
      result: strictCodec('ZaiCodingPlanState', identity),
    },
    {
      id: `${PACKAGE_NAME}#${REMOTE_NAMESPACE}/execute`,
      service: REMOTE_NAMESPACE,
      namespace: REMOTE_NAMESPACE,
      method: 'execute',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'command', wire: 'command', source: 'json', codec: strictCodec('ZaiCodingPlanCommand', parseCommand) }],
      result: strictCodec('ZaiCodingPlanWriteResult', identity),
    },
  ],
}

class ZaiCodingPlanAdapter extends LlmAdapter {
  constructor(engine) {
    super()
    this.engine = engine
  }

  providerInfo(provider) {
    return { id: provider, name: DISPLAY_NAME }
  }

  async listModels(provider) {
    if (provider !== PROVIDER_ID) return []
    return this.engine.getModels().map(model => ({
      provider,
      id: model.id,
      name: model.name,
      description: model.description || undefined,
      inputModalities: [...model.inputModalities],
    }))
  }

  async resolveModel(provider, model, signal) {
    if (provider !== PROVIDER_ID) {
      throw new LlmError('该请求不是智谱 Coding Plan 路由', 'NO_ADAPTER')
    }
    const definition = this.engine.definitionFor(model)
    if (!definition) throw new LlmError(`智谱 Coding Plan 不提供模型「${model}」`, 'UNKNOWN_MODEL')
    return this.engine.modelInfo(provider, definition, signal)
  }

  async prepareCall(provider, model, signal) {
    const definition = this.engine.definitionFor(model)
    if (provider !== PROVIDER_ID) throw new LlmError('该请求不是智谱 Coding Plan 路由', 'NO_ADAPTER')
    if (!definition) throw new LlmError(`智谱 Coding Plan 不提供模型「${model}」`, 'UNKNOWN_MODEL')
    return {
      model: this.engine.modelInfo(provider, definition, signal),
      stream: options => this.engine.stream(options, definition),
    }
  }

  imageRequestTarget(_provider, _model, image) {
    return imageRequestTargetFor(image)
  }

  stream(options) {
    return this.engine.stream(options)
  }
}

class ZaiCodingPlanService extends TypertRemoteService {
  constructor(ctx, options) {
    super(ctx, REMOTE_NAMESPACE)
    this.options = options
  }

  read() {
    this.requireOwner()
    return this.options.readState()
  }

  execute(command) {
    this.requireOwner()
    return this.options.execute(command)
  }

  // Keep this a regular method: Cordis invokes Service methods through its
  // service proxy, and ECMAScript private methods (`#...`) perform a brand
  // check against the raw instance, which the proxy is not.
  requireOwner() {
    if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
      throw new RemoteError('gateway/bad-request', '智谱 Coding Plan 账号管理仅限本机 DSH 用户访问', {})
    }
  }
}

export function apply(ctx, raw) {
  const live = raw && typeof raw.region === 'object' && raw.region !== null && typeof raw.region.get === 'function'
    ? raw
    : Config(raw ?? {})
  const current = () => readConfig(live)
  const credentialsOf = () => ctx.get('credentials')
  const editorOf = () => ctx.get('configEditor')
  const entry = ctx.fiber?.entry

  let lastUsed = null
  const manualPriority = new Map()

  function priorityUntilOf(id, now = Date.now()) {
    const entry = manualPriority.get(id)
    if (!entry) return null
    if (!(entry.until > now)) {
      manualPriority.delete(id)
      return null
    }
    return entry.until
  }

  function prioritiesObject(now = Date.now()) {
    const priorities = {}
    for (const account of current().accounts) {
      const until = priorityUntilOf(account.id, now)
      if (until !== null) priorities[account.id] = until
    }
    return priorities
  }
  const resolveApiKey = async account => {
    const credentials = credentialsOf()
    if (!credentials) return undefined
    const hit = await credentials.resolve(credentialRef(account.credentialRef))
    return hit?.value
  }

  const quota = new QuotaStore({
    getConfig: current,
    resolveApiKey,
    fetchQuota: ({ apiKey, region, signal }) => fetchQuota({
      apiKey, region, signal,
      headers: attributionHeaders(),
    }),
  })

  const hooks = {
    onAttempt(account) {
      lastUsed = { accountId: account.id, at: Date.now(), ok: null }
    },
    onSuccess(account) {
      lastUsed = { accountId: account.id, at: Date.now(), ok: true }
      quota.noteSuccess(account.id)
    },
    onFailure(account, failure) {
      lastUsed = { accountId: account.id, at: Date.now(), ok: false, error: failure?.message ?? '请求失败' }
      quota.noteFailure(account.id, failure)
      quota.markDirty()
    },
  }

  const engine = new ZaiPlanEngine({
    getConfig: current,
    getModels: () => current().models.map(toModelDefinition),
    getPriorities: prioritiesObject,
    getAttachments: () => ctx.get('attachments'),
    quota,
    resolveApiKey,
    hooks,
    headers: attributionHeaders,
  })
  const adapter = new ZaiCodingPlanAdapter(engine)
  ctx.llm.registerAdapter([PROVIDER_ID], adapter)

  async function editConfig(change) {
    const editor = editorOf()
    if (!editor) throw new CommandError('当前 DSH 配置没有启用配置编辑器，无法保存账号')
    if (!entry) throw new CommandError('找不到插件配置条目，无法保存账号')
    await editor.edit(entry, currentRaw => change(currentRaw))
  }

  function rawAccounts(configValue) {
    return Array.isArray(configValue.accounts) ? configValue.accounts : []
  }

  function rawModels(configValue) {
    const source = Array.isArray(configValue.models) && configValue.models.length > 0
      ? configValue.models
      : DEFAULT_MODELS.map(model => ({ ...model, inputModalities: [...model.inputModalities] }))
    return normalizeModels(source, {
      legacyDefaults: !(Number(configValue.modelCatalogVersion) >= MODEL_CATALOG_VERSION),
    })
  }

  function modelFromCommand(command) {
    return {
      id: command.id,
      name: command.name,
      description: command.description,
      contextWindow: command.contextWindow,
      maxTokens: command.maxTokens,
      inputModalities: [...command.inputModalities],
    }
  }

  function notifyModelsUpdated() {
    try {
      ctx.emit?.('llm/models-updated', PROVIDER_ID)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-zai-coding-plan: 无法通知模型目录更新：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async function readState() {
    await quota.ensureFresh()
    const config = current()
    const credentials = credentialsOf()
    const configured = {}
    for (const account of config.accounts) {
      try {
        if (!credentials) configured[account.id] = false
        else configured[account.id] = (await credentials.describe(credentialRef(account.credentialRef))).configured
      } catch {
        configured[account.id] = false
      }
    }
    const now = Date.now()
    const priorities = prioritiesObject(now)
    const plan = planAccounts({
      accounts: config.accounts,
      snapshots: quota.snapshotsObject(),
      errors: quota.errorsObject(),
      cooldowns: quota.cooldownsObject(),
      configured,
      priorities,
      now,
    })
    const accounts = plan.map(row => {
      const account = config.accounts.find(item => item.id === row.id)
      const snapshot = quota.snapshotOf(row.id)
      const error = quota.errorOf(row.id)
      const cooldown = quota.cooldownOf(row.id)
      const quotaStatus = snapshot
        ? (error ? 'stale' : 'ok')
        : (error ? 'error' : 'never')
      return {
        id: row.id,
        name: row.name,
        enabled: account?.enabled !== false,
        configured: Boolean(configured[row.id]),
        order: row.order,
        planStatus: row.status,
        eligible: row.eligible,
        preferred: row.preferred,
        nextResetAt: row.nextResetAt,
        weeklyResetAt: row.weeklyResetAt ?? null,
        recoveryAt: row.recoveryAt,
        cooldownUntil: cooldown && cooldown.until > now ? cooldown.until : null,
        manualPriority: row.priorityUntil !== null,
        manualPriorityUntil: row.priorityUntil ?? null,
        quota: {
          status: quotaStatus,
          level: snapshot?.level ?? null,
          planVersion: snapshot?.planVersion ?? null,
          fetchedAt: snapshot?.fetchedAt ?? null,
          windows: snapshot?.windows ?? null,
          error: error?.message ?? null,
          lastAttemptAt: quota.lastAttemptOf(row.id) ?? null,
        },
      }
    })
    const lastUsedAccount = lastUsed && config.accounts.some(account => account.id === lastUsed.accountId)
      ? lastUsed
      : null
    const canWrite = Boolean(editorOf() && credentials && entry)
    return {
      providerId: PROVIDER_ID,
      displayName: DISPLAY_NAME,
      serverTime: now,
      region: config.region,
      refreshSeconds: config.refreshSeconds,
      maxRequestImages: config.maxRequestImages,
      maxRequestImageMegabytes: config.maxRequestImageMegabytes,
      warmupEnabled: config.warmupEnabled,
      warmupThresholdPercent: config.warmupThresholdPercent,
      warmupCooldownMinutes: config.warmupCooldownMinutes,
      warmupLast: engine.lastWarmup ? { ...engine.lastWarmup } : null,
      models: config.models.map(model => ({ ...model, inputModalities: [...model.inputModalities] })),
      accounts,
      preferredAccountId: preferredAccount(plan)?.id ?? null,
      displayAccountId: displayAccount(plan)?.id ?? null,
      lastUsed: lastUsedAccount,
      canWrite,
    }
  }

  let commandQueue = Promise.resolve()
  function execute(command) {
    const run = commandQueue.then(() => runCommand(command), () => runCommand(command))
    commandQueue = run.then(() => undefined, () => undefined)
    return run
  }

  async function runCommand(rawCommand) {
    try {
      const command = parseCommand(rawCommand)
      const credentials = credentialsOf()
      if (command.kind === 'refresh') {
        await quota.ensureFresh({ force: true })
        return { success: true }
      }
      if (command.kind === 'set-region') {
        await editConfig(currentRaw => ({ ...currentRaw, region: command.region }))
        quota.invalidate()
        return { success: true }
      }
      if (command.kind === 'set-refresh-seconds') {
        await editConfig(currentRaw => ({ ...currentRaw, refreshSeconds: command.seconds }))
        quota.markDirty()
        return { success: true }
      }
      if (command.kind === 'set-image-limits') {
        await editConfig(currentRaw => ({
          ...currentRaw,
          maxRequestImages: command.maxImages,
          maxRequestImageMegabytes: command.maxMegabytes,
        }))
        return { success: true }
      }
      if (command.kind === 'set-warmup-config') {
        await editConfig(currentRaw => ({
          ...currentRaw,
          warmupEnabled: command.enabled,
          warmupThresholdPercent: command.thresholdPercent,
          warmupCooldownMinutes: command.cooldownMinutes,
        }))
        return { success: true }
      }
      if (command.kind === 'add-model') {
        await editConfig(currentRaw => {
          const models = rawModels(currentRaw)
          assertModelLimit(models)
          if (models.some(model => model.id === command.id)) throw new CommandError('模型 ID 已存在')
          return {
            ...currentRaw,
            modelCatalogVersion: MODEL_CATALOG_VERSION,
            models: [...models, modelFromCommand(command)],
          }
        })
        notifyModelsUpdated()
        return { success: true, modelId: command.id }
      }
      if (command.kind === 'update-model') {
        await editConfig(currentRaw => {
          const models = rawModels(currentRaw)
          if (!models.some(model => model.id === command.id)) throw new CommandError('模型不存在或已被删除')
          return {
            ...currentRaw,
            modelCatalogVersion: MODEL_CATALOG_VERSION,
            models: models.map(model => model.id === command.id ? modelFromCommand(command) : model),
          }
        })
        notifyModelsUpdated()
        return { success: true, modelId: command.id }
      }
      if (command.kind === 'remove-model') {
        await editConfig(currentRaw => {
          const models = rawModels(currentRaw)
          if (!models.some(model => model.id === command.id)) throw new CommandError('模型不存在或已被删除')
          if (models.length <= 1) throw new CommandError('至少保留一个模型')
          return {
            ...currentRaw,
            modelCatalogVersion: MODEL_CATALOG_VERSION,
            models: models.filter(model => model.id !== command.id),
          }
        })
        notifyModelsUpdated()
        return { success: true }
      }
      if (command.kind === 'set-account-priority') {
        const account = current().accounts.find(item => item.id === command.id)
        if (!account) throw new CommandError('账号不存在或已被删除')
        if (account.enabled === false) throw new CommandError('账号已停用，无法设为临时优先')
        manualPriority.set(command.id, { until: Date.now() + command.minutes * 60_000, setAt: Date.now() })
        return { success: true }
      }
      if (command.kind === 'clear-account-priority') {
        manualPriority.delete(command.id)
        return { success: true }
      }
      if (!credentials) throw new CommandError('当前 DSH 环境没有可用的凭据服务，无法保存 API Key')

      if (command.kind === 'add-account') {
        if (current().accounts.length >= MAX_ACCOUNTS) throw new CommandError(`最多只能添加 ${MAX_ACCOUNTS} 个账号`)
        const checked = normalizeApiKey(command.apiKey)
        if (!checked.ok) throw new CommandError(checked.reason === 'empty' ? '请输入 API Key' : 'API Key 含有不可用的空白或控制字符')
        const id = createAccountId()
        const ref = credentialRefForAccount(id)
        const created = { id, name: command.name, credentialRef: ref, enabled: true }
        await credentials.set(credentialRef(ref), checked.value)
        try {
          await editConfig(currentRaw => {
            const accounts = rawAccounts(currentRaw)
            assertAccountLimit(accounts)
            if (accounts.some(account => account.id === id || account.credentialRef === ref)) {
              throw new CommandError('账号已存在，请重试')
            }
            return { ...currentRaw, accounts: [...accounts, created] }
          })
        } catch (error) {
          try { await credentials.unset(credentialRef(ref)) } catch {}
          throw error
        }
        return { success: true, accountId: id }
      }

      if (command.kind === 'update-account') {
        const account = current().accounts.find(item => item.id === command.id)
        if (!account) throw new CommandError('账号不存在或已被删除')
        let previousKey
        let keyChanged = false
        if (command.apiKey !== undefined) {
          const checked = normalizeApiKey(command.apiKey)
          if (!checked.ok) throw new CommandError(checked.reason === 'empty' ? '请输入 API Key' : 'API Key 含有不可用的空白字符')
          const ref = credentialRef(account.credentialRef)
          previousKey = await credentials.resolve(ref)
          await credentials.set(ref, checked.value)
          keyChanged = true
        }
        try {
          await editConfig(currentRaw => {
            const accounts = rawAccounts(currentRaw)
            if (!accounts.some(item => item.id === account.id)) throw new CommandError('账号不存在或已被删除')
            return {
              ...currentRaw,
              accounts: accounts.map(item => item.id === account.id ? { ...item, name: command.name } : item),
            }
          })
        } catch (error) {
          if (keyChanged) {
            const ref = credentialRef(account.credentialRef)
            try {
              if (previousKey?.value) await credentials.set(ref, previousKey.value)
              else await credentials.unset(ref)
            } catch {}
          }
          throw error
        }
        if (keyChanged) quota.forgetAccount(account.id)
        return { success: true }
      }

      if (command.kind === 'remove-account') {
        const account = current().accounts.find(item => item.id === command.id)
        if (!account) throw new CommandError('账号不存在或已被删除')
        await editConfig(currentRaw => {
          const accounts = rawAccounts(currentRaw)
          if (!accounts.some(item => item.id === account.id)) throw new CommandError('账号不存在或已被删除')
          return { ...currentRaw, accounts: accounts.filter(item => item.id !== account.id) }
        })
        try { await credentials.unset(credentialRef(account.credentialRef)) } catch {}
        quota.forgetAccount(account.id)
        manualPriority.delete(account.id)
        return { success: true }
      }

      if (command.kind === 'set-account-enabled') {
        const account = current().accounts.find(item => item.id === command.id)
        if (!account) throw new CommandError('账号不存在或已被删除')
        await editConfig(currentRaw => ({
          ...currentRaw,
          accounts: rawAccounts(currentRaw).map(item => item.id === command.id ? { ...item, enabled: command.enabled } : item),
        }))
        if (!command.enabled) manualPriority.delete(account.id)
        if (command.enabled) quota.clearCooldown(account.id)
        quota.markDirty()
        return { success: true }
      }
      throw new CommandError('不支持的账号操作')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      ctx.logger?.warn?.(`dsh-zai-coding-plan: ${message}`)
      return { success: false, error: message }
    }
  }

  ctx.plugin(ZaiCodingPlanService, { readState, execute })
  ctx.inject(['typert'], scope => {
    scope.effect(() => scope.typert.register({
      package: PACKAGE_NAME,
      face: 'host',
      schemas: [],
      model: { services: [], events: [], objects: [] },
      invocations: remoteContribution.descriptors,
    }))
  })
}

export { PACKAGE_NAME, PROVIDER_ID, DISPLAY_NAME }
export const __internals = { Config, PlainConfig, remoteContribution, readConfig }
