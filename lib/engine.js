/** Model-call dispatch with automatic, quota-aware account selection. */

import {
  MODELS, PROVIDER_ID, chatCompletionsURL, imageRequestTargetFor, normalizeRegion,
  DEFAULT_REQUEST_IMAGE_COUNT, MAX_REQUEST_IMAGE_COUNT, DEFAULT_REQUEST_IMAGE_MEGABYTES,
  MAX_REQUEST_IMAGE_MEGABYTES, DEFAULT_WARMUP_THRESHOLD_PERCENT,
  DEFAULT_WARMUP_COOLDOWN_MINUTES,
} from './models.js'
import {
  buildChatRequest, classifyHttpFailure, classifyThrownError, fail, finishAborted, finishError, translateResponse,
} from './wire.js'
import { pickRequestCandidates, planAccounts } from './scheduler.js'
import { requestImageBudgetFailure, uniqueRetainedImageRefs } from './image-budget.js'

const FAILOVER_STATUSES = new Set([401, 402, 403, 408, 429, 500, 502, 503, 504])
// A 2xx SSE response or JSON error body can still carry an account-scoped
// error before any output. Such errors are safe to retry through the next
// candidate account just like a non-2xx response.
const FAILOVER_FAILURE_CODES = new Set(['QUOTA', 'ACCOUNT_QUOTA', 'RATE_LIMIT', 'AUTH', 'SERVER'])

function clampInteger(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

export class ZaiPlanEngine {
  constructor({
    getConfig,
    getModels = () => MODELS,
    getPriorities = () => ({}),
    getAttachments = () => undefined,
    quota,
    resolveApiKey,
    hooks = {},
    fetchImpl = globalThis.fetch,
    headers = () => ({}),
    now = () => Date.now(),
  }) {
    this.getConfig = getConfig
    this.getModels = getModels
    this.getPriorities = getPriorities
    this.getAttachments = getAttachments
    this.quota = quota
    this.resolveApiKey = resolveApiKey
    this.hooks = hooks
    this.fetchImpl = fetchImpl
    this.headers = headers
    this.now = now
    this.warmups = new Map()
    this.activeWarmups = new Set()
    this.warmupTasks = new Set()
    this.lastWarmup = null
  }

  definitionFor(id) {
    return typeof id === 'string' ? this.getModels().find(model => model.id === id) : undefined
  }

  modelInfo(provider, definition) {
    return {
      provider,
      id: definition.id,
      name: definition.name,
      description: definition.description || undefined,
      inputModalities: [...(definition.inputModalities ?? ['text'])],
      context: { contextWindow: definition.contextWindow },
      defaultMaxTokens: definition.maxTokens,
      reasoning: {
        efforts: definition.efforts.map(id => ({ id, name: id })),
        defaultEffort: definition.defaultEffort,
      },
    }
  }

  async resolveRequestImages(options, model) {
    if (!(model.inputModalities ?? ['text']).includes('image')) return {}
    const refs = uniqueRetainedImageRefs(options.messages ?? [])
    if (refs.length === 0) return {}
    const attachments = this.getAttachments()
    if (!attachments || typeof attachments.readImageRequest !== 'function') {
      throw new Error('当前 DSH 环境没有可用的附件服务，无法发送图片')
    }
    const config = this.getConfig()
    const maxImages = clampInteger(config.maxRequestImages, 1, MAX_REQUEST_IMAGE_COUNT, DEFAULT_REQUEST_IMAGE_COUNT)
    const maxMegabytes = clampInteger(config.maxRequestImageMegabytes, 1, MAX_REQUEST_IMAGE_MEGABYTES, DEFAULT_REQUEST_IMAGE_MEGABYTES)
    const maxBytes = maxMegabytes * 1024 * 1024
    const versions = new Map()
    const images = new Map()
    for (const ref of refs) {
      const version = await attachments.readImageRequest(ref, imageRequestTargetFor(ref), options.signal)
      versions.set(ref.attachmentId, version)
      images.set(ref.attachmentId, {
        mediaType: version.mediaType,
        data: Buffer.from(version.data).toString('base64'),
      })
    }
    const failure = requestImageBudgetFailure(options.messages ?? [], versions, {
      representation: 'raw',
      maxImages,
      maxBytes,
    }, `智谱 Coding Plan 请求图片超出预算（最多 ${maxImages} 张、${maxMegabytes} MB）`)
    if (failure) return { failure }
    return { images }
  }

  /** Only invoked after a real successful model call; never on startup/idle refresh. */
  async maybeWarmupAfterSuccess(usedAccountId) {
    const config = this.getConfig()
    if (config.warmupEnabled !== true) return
    const accounts = (config.accounts ?? []).filter(account => account.enabled !== false)
    if (accounts.length < 2) return
    const threshold = clampInteger(config.warmupThresholdPercent, 0, 100, DEFAULT_WARMUP_THRESHOLD_PERCENT)
    const cooldownMs = clampInteger(config.warmupCooldownMinutes, 1, 1440, DEFAULT_WARMUP_COOLDOWN_MINUTES) * 60_000
    try { await this.quota.ensureFresh() } catch {}
    const freshConfig = this.getConfig()
    const now = this.now()
    const plan = planAccounts({
      accounts: freshConfig.accounts ?? [],
      snapshots: this.quota.snapshotsObject(),
      errors: this.quota.errorsObject(),
      cooldowns: this.quota.cooldownsObject(),
      priorities: this.getPriorities(),
      now,
    })
    const preferred = plan.find(row => row.eligible)
    if (!preferred) return
    const usedRow = plan.find(row => row.id === usedAccountId)
    let target
    let trigger
    if (preferred.id !== usedAccountId) {
      // Only pre-warm when the account that just served became unavailable.
      // A mere ordering change (or a failed candidate followed by a
      // successful retry) needs no speculative probe.
      if (usedRow?.eligible) return
      target = preferred
      trigger = 'used-account-unavailable'
    } else {
      const remaining = Number(preferred.remainingScore)
      if (!(threshold > 0) || !Number.isFinite(remaining) || remaining > threshold) return
      // The active account is close to its limit: validate the next standby.
      target = plan.find(row => row.eligible && row.id !== preferred.id)
      trigger = 'low-quota'
    }
    if (!target) return
    const previous = this.warmups.get(target.id)
    if (previous && now - previous.at < cooldownMs) return
    if (this.activeWarmups.has(target.id)) return
    const account = accounts.find(item => item.id === target.id)
    if (!account) return
    let apiKey
    try { apiKey = await this.resolveApiKey(account) } catch { return }
    if (typeof apiKey !== 'string' || apiKey.trim() === '') return
    const models = this.getModels()
    const model = models.find(item => item.id === 'glm-5.3-flash')
      ?? models.find(item => (item.inputModalities ?? ['text']).includes('text'))
      ?? models[0]
    if (!model) return
    if (this.activeWarmups.has(target.id)) return
    const body = buildChatRequest({
      messages: [{ role: 'user', content: [{ type: 'text', text: 'ping' }] }],
      maxTokens: 1,
      reasoningEffort: model.efforts.includes('low') ? 'low' : model.defaultEffort,
      purpose: 'warmup',
    }, model)
    body.stream = false
    body.max_tokens = 1
    this.activeWarmups.add(target.id)
    const at = this.now()
    const result = { accountId: target.id, name: account.name, at, ok: false, trigger, model: model.id }
    try {
      const timeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(30_000)
        : undefined
      const response = await this.fetchImpl(chatCompletionsURL(normalizeRegion(freshConfig.region)), {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey.trim()}`,
          ...this.headers(),
        },
        body: JSON.stringify(body),
        signal: timeout,
      })
      if (!response.ok) {
        let text = ''
        try { text = await response.text() } catch {}
        const failure = classifyHttpFailure(response.status, text, response.headers)
        this.quota.noteFailure(target.id, failure)
        this.quota.markDirty()
        result.error = failure.message
      } else {
        try { await response.text() } catch {}
        this.quota.noteSuccess(target.id)
        this.quota.markDirty()
        result.ok = true
      }
    } catch (error) {
      const classified = classifyThrownError(error)
      const failure = classified.failure ?? { code: 'UNKNOWN', message: error instanceof Error ? error.message : String(error) }
      this.quota.noteFailure(target.id, failure)
      this.quota.markDirty()
      result.error = failure.message
    } finally {
      this.activeWarmups.delete(target.id)
      this.warmups.set(target.id, result)
      this.lastWarmup = result
      this.hooks.onWarmup?.(result)
    }
  }

  async waitForWarmup() {
    await Promise.all([...this.warmupTasks])
  }

  async *stream(options, pinnedModel) {
    if (options.provider !== PROVIDER_ID) {
      yield finishError(fail('NO_ADAPTER', '该请求不是智谱 Coding Plan 路由'))
      return
    }
    const model = pinnedModel ?? this.definitionFor(options.model)
    if (!model) {
      yield finishError(fail('UNKNOWN_MODEL', `智谱 Coding Plan 不提供模型「${String(options.model)}」`))
      return
    }
    if (options.reasoningEffort !== undefined && !model.efforts.includes(String(options.reasoningEffort))) {
      yield finishError(fail('UNSUPPORTED_REASONING_EFFORT', `模型 ${model.id} 不支持思考强度 ${String(options.reasoningEffort)}`))
      return
    }
    if (options.signal?.aborted) {
      yield finishAborted()
      return
    }
    let imageResult
    try {
      imageResult = await this.resolveRequestImages(options, model)
    } catch (error) {
      yield finishError(fail('ATTACHMENT_UNAVAILABLE', error instanceof Error ? error.message : String(error)))
      return
    }
    if (imageResult.failure) {
      // Let DSH's image-offload recovery replace the oldest image
      // occurrences and retry, instead of failing the conversation.
      yield finishError(imageResult.failure)
      return
    }
    const images = imageResult.images
    let body
    try {
      body = buildChatRequest(options, model, images)
    } catch (error) {
      yield finishError(fail('INVALID_REQUEST', error instanceof Error ? error.message : String(error)))
      return
    }

    try {
      await this.quota.ensureFresh({ signal: options.signal })
    } catch {
      // Quota lookup is advisory; the cached state and normal model request still work.
    }
    if (options.signal?.aborted) {
      yield finishAborted()
      return
    }

    const config = this.getConfig()
    const accounts = config.accounts ?? []
    const now = this.now()
    const plan = planAccounts({
      accounts,
      snapshots: this.quota.snapshotsObject(),
      errors: this.quota.errorsObject(),
      cooldowns: this.quota.cooldownsObject(),
      priorities: this.getPriorities(),
      now,
    })
    const ids = pickRequestCandidates(plan)
      .filter(id => accounts.some(account => account.id === id && account.enabled !== false))
    if (ids.length === 0) {
      yield finishError(fail('MISSING_CREDENTIAL', '尚未配置可用的智谱 Coding Plan 账号。请打开 设置 → 智谱 Coding Plan 添加账号和 API Key'))
      return
    }

    const region = normalizeRegion(config.region)
    const url = chatCompletionsURL(region)
    let lastFailure
    let attempted = 0

    for (const id of ids) {
      if (options.signal?.aborted) {
        yield finishAborted()
        return
      }
      const account = accounts.find(entry => entry.id === id)
      if (!account || account.enabled === false) continue
      let apiKey
      try {
        apiKey = await this.resolveApiKey(account)
      } catch (error) {
        lastFailure = fail('MISSING_CREDENTIAL', `无法读取账号「${account.name}」的 API Key：${error instanceof Error ? error.message : String(error)}`)
        continue
      }
      if (typeof apiKey !== 'string' || apiKey.trim() === '') {
        lastFailure = fail('MISSING_CREDENTIAL', `账号「${account.name}」还没有配置 API Key`)
        continue
      }
      const key = apiKey.trim()
      attempted++
      this.hooks.onAttempt?.(account, { model: model.id })

      let response
      try {
        response = await this.fetchImpl(url, {
          method: 'POST',
          headers: {
            accept: 'text/event-stream',
            'content-type': 'application/json',
            authorization: `Bearer ${key}`,
            ...this.headers(),
          },
          body: JSON.stringify(body),
          signal: options.signal,
        })
      } catch (error) {
        const classified = classifyThrownError(error, options.signal)
        if (classified.aborted) {
          yield finishAborted()
          return
        }
        this.hooks.onFailure?.(account, classified.failure)
        yield finishError(classified.failure)
        return
      }

      if (!response.ok) {
        let text = ''
        try { text = await response.text() } catch {}
        if (options.signal?.aborted) {
          yield finishAborted()
          return
        }
        const failure = classifyHttpFailure(response.status, text, response.headers)
        this.hooks.onFailure?.(account, failure)
        lastFailure = failure
        if (FAILOVER_STATUSES.has(response.status) || failure.code === 'QUOTA') continue
        yield finishError(failure)
        return
      }

      let terminal
      let emitted = false
      let retryableFailure
      try {
        for await (const chunk of translateResponse(response, { model: model.id, signal: options.signal })) {
          if (chunk.type === 'finish') {
            terminal = chunk.reason
            if (terminal.kind === 'error' && !emitted && FAILOVER_FAILURE_CODES.has(terminal.failure?.code)) {
              // Hold the failure back: yield nothing from this attempt and
              // retry the next account transparently.
              retryableFailure = terminal.failure
              break
            }
            yield chunk
          } else {
            emitted = true
            yield chunk
          }
        }
      } catch (error) {
        const classified = classifyThrownError(error, options.signal)
        if (classified.aborted) {
          yield finishAborted()
          return
        }
        this.hooks.onFailure?.(account, classified.failure)
        yield finishError(classified.failure)
        return
      }
      if (retryableFailure) {
        this.hooks.onFailure?.(account, retryableFailure)
        lastFailure = retryableFailure
        continue
      }
      if (!terminal) {
        const failure = fail('STREAM_CLOSED', '智谱 Coding Plan 流在完成信号之前关闭')
        this.hooks.onFailure?.(account, failure)
        yield finishError(failure)
        return
      }
      if (terminal.kind === 'error') {
        this.hooks.onFailure?.(account, terminal.failure)
        return
      }
      if (terminal.kind === 'aborted') return
      this.hooks.onSuccess?.(account)
      if (this.getConfig().warmupEnabled === true) {
        const task = this.maybeWarmupAfterSuccess(account.id).catch(() => {}).finally(() => this.warmupTasks.delete(task))
        this.warmupTasks.add(task)
      }
      return
    }

    if (lastFailure) {
      yield finishError({
        ...lastFailure,
        message: attempted > 1 ? `${lastFailure.message}（已尝试 ${attempted} 个账号）` : lastFailure.message,
      })
    } else {
      yield finishError(fail('MISSING_CREDENTIAL', '没有可用的智谱 Coding Plan 账号：请检查账号已启用并填写 API Key'))
    }
  }
}
