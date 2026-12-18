/** OpenAI-compatible Chat Completions request/stream translation for DSH. */

const EMPTY_RESPONSE_MESSAGE = '智谱 Coding Plan 返回了空响应，请稍后重试'
const STREAM_CLOSED_MESSAGE = '智谱 Coding Plan 流在完成信号之前关闭'

export function fail(code, message, extra = {}) {
  return { code, message, ...extra }
}

export function finishError(failure) {
  return { type: 'finish', reason: { kind: 'error', failure } }
}

export function finishAborted(message = '智谱 Coding Plan 请求已取消') {
  return { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message } } }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function textOfContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(block => {
    if (typeof block === 'string') return block
    if (!isRecord(block)) return ''
    if (block.type === 'text') return typeof block.text === 'string' ? block.text : ''
    if (block.type === 'image') return block.attachment?.name ? `[image: ${block.attachment.name}]` : '[image]'
    if (block.type === 'file') return block.attachment?.name ? `[file: ${block.attachment.name}]` : '[file]'
    return ''
  }).join('')
}

function imagePlaceholder(block) {
  return block?.attachment?.name ? `[image: ${block.attachment.name}]` : '[image]'
}

function contentParts(content, images) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  let hasImage = false
  const parts = []
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push({ type: 'text', text: block })
      continue
    }
    if (!isRecord(block)) continue
    if (block.type === 'text') {
      if (typeof block.text === 'string' && block.text.length > 0) parts.push({ type: 'text', text: block.text })
      continue
    }
    if (block.type === 'image') {
      if (block.offloaded === true) {
        parts.push({ type: 'text', text: imagePlaceholder(block) })
        continue
      }
      const version = images?.get(block.attachment?.attachmentId)
      if (version) {
        hasImage = true
        parts.push({
          type: 'image_url',
          image_url: { url: `data:${version.mediaType};base64,${version.data}` },
        })
      } else {
        parts.push({ type: 'text', text: imagePlaceholder(block) })
      }
      continue
    }
    if (block.type === 'file') {
      parts.push({ type: 'text', text: block.attachment?.name ? `[file: ${block.attachment.name}]` : '[file]' })
    }
  }
  if (!hasImage) return parts.map(part => part.text).join('')
  return parts
}

function reasoningOfContent(content) {
  if (!Array.isArray(content)) return ''
  return content.filter(block => block?.type === 'reasoning' && typeof block.text === 'string').map(block => block.text).join('')
}

function toolCallsOfContent(content) {
  if (!Array.isArray(content)) return []
  return content.filter(block => block?.type === 'tool-call').map(block => ({
    id: String(block.id ?? ''),
    type: 'function',
    function: {
      name: String(block.name ?? ''),
      arguments: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments ?? {}),
    },
  }))
}

/** Convert DSH's provider-neutral messages into Chat Completions messages. */
export function toOpenAiMessages(options, images) {
  const messages = []
  if (typeof options.system === 'string' && options.system.length > 0) {
    messages.push({ role: 'system', content: options.system })
  }
  for (const message of options.messages ?? []) {
    switch (message.role) {
      case 'system':
      case 'developer': {
        const content = textOfContent(message.content)
        if (content.length > 0) messages.push({ role: 'system', content })
        break
      }
      case 'assistant': {
        const content = textOfContent(message.content)
        const reasoning = reasoningOfContent(message.content)
        const toolCalls = toolCallsOfContent(message.content)
        const out = { role: 'assistant', content }
        if (reasoning.length > 0) out.reasoning_content = reasoning
        if (toolCalls.length > 0) out.tool_calls = toolCalls
        if (content.length > 0 || reasoning.length > 0 || toolCalls.length > 0) messages.push(out)
        break
      }
      case 'tool': {
        const callId = message.toolCallId ?? message.source?.callId ?? ''
        const content = textOfContent(message.content)
        messages.push({ role: 'tool', tool_call_id: String(callId), content })
        break
      }
      case 'user':
      default: {
        const content = contentParts(message.content, images)
        messages.push({ role: 'user', content })
        break
      }
    }
  }
  return messages
}

export function toOpenAiTools(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return undefined
  return tools.map(tool => ({
    type: 'function',
    function: {
      name: String(tool.name),
      description: String(tool.description ?? ''),
      parameters: isRecord(tool.parameters) ? tool.parameters : { type: 'object', properties: {} },
    },
  }))
}

function estimateTokens(messages) {
  let chars = 0
  for (const message of messages) {
    if (typeof message.content === 'string') chars += message.content.length
    else if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (part?.type === 'text') chars += String(part.text ?? '').length
        else if (part?.type === 'image_url') chars += 1024
      }
    }
    if (message.reasoning_content) chars += String(message.reasoning_content).length
    if (message.tool_calls) chars += JSON.stringify(message.tool_calls).length
  }
  return Math.ceil(chars / 3)
}

/**
 * Build the Chat Completions body for one call. Reasoning models always run
 * with thinking enabled; `clear_thinking: false` preserves prior reasoning for
 * GLM-5.3+ preserved-thinking behavior.
 */
export function buildChatRequest(options, model, images) {
  const effort = options.reasoningEffort ?? (options.purpose === 'session-title' ? 'low' : model.defaultEffort ?? 'max')
  if (!model.efforts.includes(String(effort))) {
    throw new Error(`模型 ${model.id} 不支持思考强度 ${String(effort)}`)
  }
  const messages = toOpenAiMessages(options, images)
  const requestedMax = Number(options.maxTokens)
  let maxTokens = Number.isFinite(requestedMax) && requestedMax > 0
    ? Math.floor(requestedMax)
    : (options.purpose === 'session-title' ? Math.min(4096, model.maxTokens) : model.maxTokens)
  maxTokens = Math.max(1, Math.min(model.maxTokens, maxTokens))
  if (options.purpose === 'session-title') maxTokens = Math.min(maxTokens, 4096)
  if (options.purpose !== 'session-title') {
    const estimate = estimateTokens(messages)
    const room = model.contextWindow - estimate - 2048
    if (room > 0) maxTokens = Math.min(maxTokens, Math.max(1024, room))
  }
  const body = {
    model: model.id,
    messages,
    stream: true,
    thinking: { type: 'enabled', clear_thinking: false },
    reasoning_effort: String(effort),
    max_tokens: maxTokens,
  }
  const tools = toOpenAiTools(options.tools)
  if (tools) {
    body.tools = tools
    body.tool_choice = 'auto'
  }
  if (Number.isFinite(Number(options.temperature))) body.temperature = Number(options.temperature)
  if (Array.isArray(options.stop) && options.stop.length > 0) body.stop = [...options.stop]
  return body
}

/** Map an OpenAI-compatible usage block to DSH's disjoint token counters. */
export function mapUsage(raw) {
  if (!isRecord(raw)) return undefined
  const prompt = Number(raw.prompt_tokens ?? raw.input_tokens)
  const completion = Number(raw.completion_tokens ?? raw.output_tokens)
  if (!Number.isFinite(prompt) && !Number.isFinite(completion)) return undefined
  const safePrompt = Number.isFinite(prompt) ? Math.max(0, prompt) : 0
  const safeCompletion = Number.isFinite(completion) ? Math.max(0, completion) : 0
  const cachedRaw = raw.prompt_tokens_details?.cached_tokens ?? raw.prompt_cache_hit_tokens ?? raw.cached_tokens ?? 0
  const cached = Number.isFinite(Number(cachedRaw)) ? Math.max(0, Number(cachedRaw)) : 0
  const reasoningRaw = raw.completion_tokens_details?.reasoning_tokens ?? raw.reasoning_tokens ?? 0
  const reasoning = Number.isFinite(Number(reasoningRaw)) ? Math.max(0, Number(reasoningRaw)) : 0
  const totalRaw = raw.total_tokens
  const output = {
    inputTokens: Math.max(0, safePrompt - cached),
    outputTokens: safeCompletion,
  }
  if (Number.isFinite(Number(totalRaw))) output.totalTokens = Math.max(0, Number(totalRaw))
  else if (safePrompt + safeCompletion > 0) output.totalTokens = safePrompt + safeCompletion
  if (cached > 0) output.cacheReadTokens = cached
  if (reasoning > 0) output.reasoningTokens = reasoning
  return output
}

/** Incremental Server-Sent Events parser, safe across arbitrary chunk boundaries. */
export class SseParser {
  constructor(onEvent) {
    this.onEvent = onEvent
    this.buffer = ''
    this.dataLines = []
    this.eventName = ''
  }

  feed(text) {
    this.buffer += text
    let hold = ''
    if (this.buffer.endsWith('\r')) {
      hold = '\r'
      this.buffer = this.buffer.slice(0, -1)
    }
    this.buffer = this.buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    let index
    while ((index = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, index)
      this.buffer = this.buffer.slice(index + 1)
      this.#line(line)
    }
    this.buffer += hold
  }

  #line(line) {
    if (line === '') {
      this.#dispatch()
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') this.dataLines.push(value)
    else if (field === 'event') this.eventName = value
  }

  #dispatch() {
    if (this.dataLines.length === 0) {
      this.eventName = ''
      return
    }
    const event = { event: this.eventName || 'message', data: this.dataLines.join('\n') }
    this.dataLines = []
    this.eventName = ''
    this.onEvent(event)
  }

  finish() {
    const rest = this.buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    this.buffer = ''
    if (rest.length > 0) {
      for (const line of rest.split('\n')) this.#line(line)
    }
    this.#dispatch()
  }
}

export function parseSseText(text) {
  const events = []
  const parser = new SseParser(event => events.push(event))
  parser.feed(String(text ?? ''))
  parser.finish()
  return events
}

async function* readSseEvents(body, signal) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const queue = []
  const parser = new SseParser(event => queue.push(event))
  try {
    while (true) {
      if (signal?.aborted) throw signal.reason ?? Object.assign(new Error('Aborted'), { name: 'AbortError' })
      const { done, value } = await reader.read()
      if (done) break
      parser.feed(decoder.decode(value, { stream: true }))
      while (queue.length > 0) yield queue.shift()
    }
    const rest = decoder.decode()
    if (rest) parser.feed(rest)
    parser.finish()
    while (queue.length > 0) yield queue.shift()
  } finally {
    try { reader.releaseLock() } catch {}
  }
}

function extractError(raw) {
  if (!isRecord(raw)) return { message: undefined, code: undefined, type: undefined }
  if (isRecord(raw.error)) {
    return {
      message: typeof raw.error.message === 'string' ? raw.error.message : undefined,
      code: raw.error.code !== undefined ? String(raw.error.code) : undefined,
      type: typeof raw.error.type === 'string' ? raw.error.type : undefined,
    }
  }
  return {
    message: typeof raw.message === 'string' ? raw.message : typeof raw.msg === 'string' ? raw.msg : undefined,
    code: raw.code !== undefined ? String(raw.code) : undefined,
    type: typeof raw.type === 'string' ? raw.type : undefined,
  }
}

function parseBodyError(bodyText) {
  if (typeof bodyText !== 'string' || bodyText.trim() === '') return {}
  try {
    const parsed = JSON.parse(bodyText)
    return extractError(parsed)
  } catch {
    return { message: bodyText.replace(/\s+/g, ' ').trim().slice(0, 400) }
  }
}

function parseRetryAfter(value) {
  if (value === null || value === undefined || value === '') return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000)
  const date = Date.parse(String(value))
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined
}

// Official BigModel business codes (https://docs.bigmodel.cn/cn/faq/api-code).
// 429 is overloaded for both rate limits and plan quota/exhaustion; the code
// itself is the reliable discriminator for cooldown accounting.
const QUOTA_ERROR_CODES = new Set([
  '1113', // account overdue
  '1308', // time-window limit reached
  '1309', // Coding Plan expired
  '1310', // weekly/monthly limit reached
  '1311', // subscription does not include the model
  '1314', // enterprise plan invalid
  '1315', // API key type mismatch
  '1316', '1317', // 5h / 7d limit, no pay-as-you-go fallback
  '1318', '1319', // 5h / 7d limit, sub-account monthly cap
  '1320', '1321', // 5h / 7d limit, enterprise monthly cap
])
const RATE_LIMIT_ERROR_CODES = new Set([
  '1302', // rate limit
  '1305', // model overloaded / too busy
  '1313', // fair-use rate limit
])
const SERVER_ERROR_CODES = new Set(['1200', '1230', '1234'])

function providerErrorCode(detail) {
  const code = String(detail.code ?? '').trim().toLowerCase()
  if (QUOTA_ERROR_CODES.has(code)) return 'QUOTA'
  if (RATE_LIMIT_ERROR_CODES.has(code)) return 'RATE_LIMIT'
  if (SERVER_ERROR_CODES.has(code)) return 'SERVER'
  if (code === '1301') return 'CONTENT_REFUSED'
  const raw = `${detail.code ?? ''} ${detail.type ?? ''} ${detail.message ?? ''}`.toLowerCase()
  if (/1301|content[_ -]?filter|content[_ -]?policy|sensitive|敏感|违规|安全/.test(raw)) return 'CONTENT_REFUSED'
  if (/insufficient[_ -]?(balance|quota)|quota[_ -]?(exceeded|exhausted)|余额不足|欠费|额度.*(用尽|耗尽|不足)/.test(raw)) return 'QUOTA'
  if (/rate[_ -]?limit|too many requests|限流|请求过于频繁/.test(raw)) return 'RATE_LIMIT'
  if (/context[_ -]?(length|window)|maximum context|too many tokens|上下文.*(过长|超限)/.test(raw)) return 'CONTEXT_WINDOW_EXCEEDED'
  if (/model.*(not[_ -]?found|not[_ -]?exist|unknown|不存在|不支持)/.test(raw)) return 'UNKNOWN_MODEL'
  if (/invalid.*api[_ -]?key|unauthori[sz]ed|authentication|api[_ -]?key.*invalid|令牌.*无效|鉴权失败/.test(raw)) return 'AUTH'
  return undefined
}

/** Classify a non-2xx chat completion response into a DSH failure. */
export function classifyHttpFailure(status, bodyText, headers) {
  const detail = parseBodyError(bodyText)
  const rawMessage = detail.message || (typeof bodyText === 'string' && bodyText.trim() ? bodyText.replace(/\s+/g, ' ').trim().slice(0, 300) : '')
  const derived = providerErrorCode(detail)
  let code
  if (status === 401 || status === 403) code = 'AUTH'
  else if (status === 402) code = 'QUOTA'
  else if (status === 408) code = 'TIMEOUT'
  else if (status === 429) code = derived === 'QUOTA' ? 'QUOTA' : 'RATE_LIMIT'
  else if (status === 400 || status === 422) code = derived && derived !== 'RATE_LIMIT' ? derived : 'INVALID_REQUEST'
  else if (status === 404) code = derived === 'UNKNOWN_MODEL' ? 'UNKNOWN_MODEL' : 'INVALID_REQUEST'
  else if (status >= 500) code = 'SERVER'
  else code = `HTTP_${status}`
  const prefix = status === 401 || status === 403 ? '智谱 Coding Plan 鉴权失败' : `智谱 Coding Plan 返回 HTTP ${status}`
  const message = rawMessage ? `${prefix}：${rawMessage}` : prefix
  let retryAfter
  if (headers && typeof headers.get === 'function') {
    retryAfter = parseRetryAfter(headers.get('retry-after') ?? headers.get('x-ratelimit-reset-requests') ?? headers.get('x-ratelimit-reset'))
  }
  return {
    code,
    message,
    ...(status ? { status } : {}),
    ...(retryAfter !== undefined ? { providerRetryAfterMs: retryAfter } : {}),
  }
}

export function classifyThrownError(error, signal) {
  if (signal?.aborted || error?.name === 'AbortError') return { aborted: true, failure: { code: 'ABORTED', message: '智谱 Coding Plan 请求已取消' } }
  if (error?.name === 'TimeoutError') return { failure: { code: 'TIMEOUT', message: '智谱 Coding Plan 请求超时' } }
  const cause = error?.cause && typeof error.cause === 'object' ? error.cause : undefined
  const code = cause?.code ?? error?.code
  const detail = [error?.message, cause?.message].filter(Boolean).join(' / ').slice(0, 300)
  if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') {
    return { failure: { code: 'TIMEOUT', message: `连接智谱 Coding Plan 超时${detail ? `：${detail}` : ''}` } }
  }
  return { failure: { code: 'TRANSPORT', message: `无法连接智谱 Coding Plan${detail ? `：${detail}` : ''}` } }
}

function eventErrorFailure(payload) {
  const detail = extractError(payload)
  const code = providerErrorCode(detail) ?? 'UNKNOWN'
  const message = detail.message ? `智谱 Coding Plan 流内错误：${detail.message}` : '智谱 Coding Plan 流内返回错误'
  return fail(code, message, { providerRetryAfterMs: undefined, ...(detail.code ? { requestId: detail.code } : {}) })
}

function asString(value) {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  try { return JSON.stringify(value) } catch { return String(value) }
}

/** Incremental OpenAI delta -> DSH StreamChunk translator. */
export class OpenAiTranslator {
  constructor({ model } = {}) {
    this.model = model
    this.blocks = new Map()
    this.order = []
    this.nextIndex = 0
    this.usage = undefined
    this.finishReason = undefined
    this.sawDone = false
    this.sawOutput = false
    this.sawToolCall = false
    this.error = undefined
    this.toolSeq = 0
  }

  #block(key, blockType) {
    let block = this.blocks.get(key)
    if (!block) {
      block = {
        key, blockType, index: this.nextIndex++, started: false,
        text: '', id: undefined, name: '', args: '', closed: false,
      }
      this.blocks.set(key, block)
      this.order.push(key)
    }
    return block
  }

  *#start(block) {
    if (block.started) return
    block.started = true
    yield { type: 'block-start', index: block.index, blockType: block.blockType }
  }

  *#textBlock(kind, text) {
    if (typeof text !== 'string' || text.length === 0) return
    const key = kind === 'reasoning' ? 'reasoning' : 'text'
    const block = this.#block(key, kind)
    yield* this.#start(block)
    block.text += text
    this.sawOutput = true
    yield { type: kind === 'reasoning' ? 'reasoning-delta' : 'text-delta', index: block.index, text }
  }

  #contentText(content) {
    if (typeof content === 'string') return content
    if (!Array.isArray(content)) return ''
    return content.map(part => typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '').join('')
  }

  *delta(delta) {
    if (!isRecord(delta)) return
    const reasoning = delta.reasoning_content ?? delta.reasoning
    if (typeof reasoning === 'string' && reasoning.length > 0) yield* this.#textBlock('reasoning', reasoning)
    const content = this.#contentText(delta.content)
    if (content.length > 0) yield* this.#textBlock('text', content)
    if (Array.isArray(delta.tool_calls)) {
      for (const call of delta.tool_calls) {
        if (!isRecord(call)) continue
        const toolIndex = Number.isInteger(call.index) ? call.index : 0
        const key = `tool:${toolIndex}`
        const block = this.#block(key, 'tool-call')
        if (block.closed) continue
        if (!block.id) {
          block.id = typeof call.id === 'string' && call.id.length > 0
            ? call.id
            : `call_${toolIndex}_${++this.toolSeq}`
        }
        const fn = isRecord(call.function) ? call.function : call
        const namePart = typeof fn.name === 'string' ? fn.name : ''
        if (namePart && !block.name) block.name = namePart
        yield* this.#start(block)
        const argsPart = asString(fn.arguments ?? fn.parameters ?? '')
        const nameChanged = block.name !== block.lastName
        if (!block.startedOnce || nameChanged || argsPart.length > 0) {
          if (argsPart.length > 0 || !block.startedOnce) this.sawOutput = true
          yield {
            type: 'tool-call-delta', index: block.index, id: block.id,
            ...(block.name ? { name: block.name } : {}),
            argumentsDelta: argsPart,
          }
          block.startedOnce = true
          block.lastName = block.name
          block.args += argsPart
        }
        this.sawToolCall = true
        this.sawOutput = true
      }
    }
  }

  setUsage(raw) {
    const mapped = mapUsage(raw)
    if (mapped) this.usage = mapped
  }

  setFinishReason(value) {
    if (typeof value === 'string' && value.length > 0) this.finishReason = value
  }

  markDone() { this.sawDone = true }

  fail(failure) { this.error = failure }

  *finalize() {
    if (this.error) {
      yield finishError(this.error)
      return
    }
    if (!this.finishReason && !this.sawDone) {
      yield finishError(fail('STREAM_CLOSED', STREAM_CLOSED_MESSAGE))
      return
    }
    let finish
    const reason = (this.finishReason ?? '').toLowerCase()
    if (reason === 'tool_calls' || reason === 'function_call' || (!reason && this.sawToolCall) || (reason === 'stop' && this.sawToolCall)) {
      finish = { kind: 'tool-calls' }
    } else if (reason === 'length') {
      finish = { kind: 'max-tokens' }
    } else if (reason === 'content_filter' || reason === 'sensitive' || reason === 'refusal') {
      yield finishError(fail('CONTENT_REFUSED', '智谱 Coding Plan 因内容安全策略拒绝了该响应'))
      return
    } else if (reason === 'network_error') {
      yield finishError(fail('SERVER', '智谱 Coding Plan 流以网络错误结束'))
      return
    } else if (reason === 'stop' || reason === '' || reason === 'end_turn' || reason === 'stop_sequence') {
      if (!this.sawOutput) {
        yield finishError(fail('EMPTY_RESPONSE', EMPTY_RESPONSE_MESSAGE))
        return
      }
      finish = { kind: 'stop' }
    } else if (!this.sawOutput) {
      yield finishError(fail('EMPTY_RESPONSE', EMPTY_RESPONSE_MESSAGE))
      return
    } else {
      finish = { kind: this.sawToolCall ? 'tool-calls' : 'stop' }
    }

    for (const key of this.order) {
      const block = this.blocks.get(key)
      if (!block || !block.started || block.closed) continue
      block.closed = true
      let finalBlock
      if (block.blockType === 'text') finalBlock = { type: 'text', text: block.text }
      else if (block.blockType === 'reasoning') finalBlock = { type: 'reasoning', text: block.text }
      else finalBlock = { type: 'tool-call', id: block.id, name: block.name, arguments: block.args }
      yield { type: 'block-end', index: block.index, block: finalBlock }
    }
    if (this.usage) yield { type: 'usage', usage: this.usage }
    yield { type: 'finish', reason: finish }
  }
}

/** Translate parsed SSE events (after HTTP 2xx) into DSH StreamChunks. */
export function* translateSseEvents(events, context = {}) {
  const translator = new OpenAiTranslator(context)
  for (const event of events) {
    const data = typeof event?.data === 'string' ? event.data.trim() : ''
    if (data === '') continue
    if (data === '[DONE]') {
      translator.markDone()
      break
    }
    let payload
    try { payload = JSON.parse(data) } catch {
      translator.fail(fail('STREAM_PROTOCOL_ERROR', '智谱 Coding Plan 流式响应不是有效的 JSON'))
      break
    }
    if (!isRecord(payload)) continue
    if (event.event === 'error' || payload.error) {
      translator.fail(eventErrorFailure(payload.error ? payload : { error: payload }))
      break
    }
    if (payload.usage) translator.setUsage(payload.usage)
    const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined
    if (!choice) {
      if (typeof payload.code === 'string' || typeof payload.code === 'number') {
        const detail = extractError(payload)
        if (detail.message && !payload.choices) {
          translator.fail(eventErrorFailure(payload))
          break
        }
      }
      continue
    }
    if (choice.finish_reason !== undefined && choice.finish_reason !== null) translator.setFinishReason(choice.finish_reason)
    const delta = choice.delta ?? choice.message
    yield* translator.delta(delta)
  }
  yield* translator.finalize()
}

export function* translateSseText(text, context = {}) {
  yield* translateSseEvents(parseSseText(text), context)
}

/** Translate a non-streaming Chat Completions JSON body. */
export function* translateJsonCompletion(payload, context = {}) {
  if (!isRecord(payload)) {
    yield finishError(fail('MALFORMED_RESPONSE', '智谱 Coding Plan 返回了无法识别的响应'))
    return
  }
  if (payload.error) {
    yield finishError(eventErrorFailure(payload))
    return
  }
  const translator = new OpenAiTranslator(context)
  if (payload.usage) translator.setUsage(payload.usage)
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined
  if (!choice) {
    const detail = extractError(payload)
    if (detail.message) {
      translator.fail(fail(providerErrorCode(detail) ?? 'UNKNOWN', `智谱 Coding Plan 返回错误：${detail.message}`))
    } else {
      translator.fail(fail('MALFORMED_RESPONSE', '智谱 Coding Plan 返回中没有 choices'))
    }
    yield* translator.finalize()
    return
  }
  translator.setFinishReason(choice.finish_reason ?? 'stop')
  translator.markDone()
  yield* translator.delta(choice.message ?? choice.delta ?? {})
  yield* translator.finalize()
}

/** Translate an HTTP 2xx fetch Response into DSH StreamChunks. */
export async function* translateResponse(response, context = {}) {
  const contentType = String(response?.headers?.get?.('content-type') ?? '').toLowerCase()
  if (contentType.includes('text/event-stream') && response.body) {
    const translator = new OpenAiTranslator(context)
    for await (const event of readSseEvents(response.body, context.signal)) {
      const data = typeof event?.data === 'string' ? event.data.trim() : ''
      if (data === '') continue
      if (data === '[DONE]') { translator.markDone(); break }
      let payload
      try { payload = JSON.parse(data) } catch {
        translator.fail(fail('STREAM_PROTOCOL_ERROR', '智谱 Coding Plan 流式响应不是有效的 JSON'))
        break
      }
      if (!isRecord(payload)) continue
      if (event.event === 'error' || payload.error) {
        translator.fail(eventErrorFailure(payload.error ? payload : { error: payload }))
        break
      }
      if (payload.usage) translator.setUsage(payload.usage)
      const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined
      if (!choice) {
        if (payload.code !== undefined && !payload.choices) {
          const detail = extractError(payload)
          if (detail.message) {
            translator.fail(eventErrorFailure(payload))
            break
          }
        }
        continue
      }
      if (choice.finish_reason !== undefined && choice.finish_reason !== null) translator.setFinishReason(choice.finish_reason)
      yield* translator.delta(choice.delta ?? choice.message)
    }
    yield* translator.finalize()
    return
  }
  const text = await response.text()
  let payload
  try { payload = JSON.parse(text) } catch {
    yield finishError(fail('MALFORMED_RESPONSE', '智谱 Coding Plan 返回了无法解析的响应'))
    return
  }
  yield* translateJsonCompletion(payload, context)
}

export const WIRE_MESSAGES = Object.freeze({
  EMPTY_RESPONSE_MESSAGE,
  STREAM_CLOSED_MESSAGE,
})
