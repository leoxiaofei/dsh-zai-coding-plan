/** Model-call dispatch with automatic, quota-aware account selection. */

import {
  MODELS, PROVIDER_ID, chatCompletionsURL, imageRequestTargetFor, normalizeRegion,
} from './models.js'
import {
  buildChatRequest, classifyHttpFailure, classifyThrownError, fail, finishAborted, finishError, translateResponse,
} from './wire.js'
import { pickRequestCandidates, planAccounts } from './scheduler.js'

const FAILOVER_STATUSES = new Set([401, 402, 403, 408, 429, 500, 502, 503, 504])
// A 2xx SSE response or JSON error body can still carry an account-scoped
// error before any output. Such errors are safe to retry through the next
// candidate account just like a non-2xx response.
const FAILOVER_FAILURE_CODES = new Set(['QUOTA', 'ACCOUNT_QUOTA', 'RATE_LIMIT', 'AUTH', 'SERVER'])
const MAX_REQUEST_IMAGES = 8
const MAX_REQUEST_IMAGE_BYTES = 20 * 1024 * 1024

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
    if (!(model.inputModalities ?? ['text']).includes('image')) return undefined
    const refs = new Map()
    for (const message of options.messages ?? []) {
      if (!Array.isArray(message.content)) continue
      for (const block of message.content) {
        if (block?.type !== 'image' || block.offloaded === true) continue
        const attachment = block.attachment
        if (attachment?.attachmentId) refs.set(attachment.attachmentId, attachment)
      }
    }
    if (refs.size === 0) return undefined
    if (refs.size > MAX_REQUEST_IMAGES) {
      throw new Error(`单次请求最多发送 ${MAX_REQUEST_IMAGES} 张图片`)
    }
    const attachments = this.getAttachments()
    if (!attachments || typeof attachments.readImageRequest !== 'function') {
      throw new Error('当前 DSH 环境没有可用的附件服务，无法发送图片')
    }
    const images = new Map()
    let encodedBytes = 0
    for (const ref of refs.values()) {
      const version = await attachments.readImageRequest(ref, imageRequestTargetFor(ref), options.signal)
      encodedBytes += Number(version.bytes) || 0
      if (encodedBytes > MAX_REQUEST_IMAGE_BYTES) {
        throw new Error('单次请求图片总大小超过 20 MB，请减少或压缩图片')
      }
      images.set(ref.attachmentId, {
        mediaType: version.mediaType,
        data: Buffer.from(version.data).toString('base64'),
      })
    }
    return images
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
    let images
    try {
      images = await this.resolveRequestImages(options, model)
    } catch (error) {
      yield finishError(fail('ATTACHMENT_UNAVAILABLE', error instanceof Error ? error.message : String(error)))
      return
    }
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
