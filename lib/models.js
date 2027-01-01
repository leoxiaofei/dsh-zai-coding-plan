/** Static model catalog and official endpoint mapping for GLM Coding Plan. */

export const PACKAGE_NAME = 'dsh-zai-coding-plan'
export const PROVIDER_ID = 'zai-coding-plan'
export const DISPLAY_NAME = '智谱 Coding Plan'
export const DISPLAY_NAME_EN = 'Zhipu Coding Plan'
export const SETTINGS_SECTION_ID = 'zai-coding-plan'
export const REMOTE_NAMESPACE = 'zaiCodingPlan'

export const MIN_ACCOUNTS = 0
export const MAX_ACCOUNTS = 20
export const MAX_MODELS = 50
/** Version of built-in model metadata defaults; 2 adds ZCode-derived input types. */
export const MODEL_CATALOG_VERSION = 2
export const MIN_REFRESH_SECONDS = 15
export const MAX_REFRESH_SECONDS = 3600
export const DEFAULT_REFRESH_SECONDS = 60
export const DEFAULT_REGION = 'cn'
export const REGIONS = ['cn', 'global']
export const DEFAULT_REQUEST_IMAGE_COUNT = 20
export const MIN_REQUEST_IMAGE_COUNT = 1
export const MAX_REQUEST_IMAGE_COUNT = 50
export const DEFAULT_REQUEST_IMAGE_MEGABYTES = 20
export const MIN_REQUEST_IMAGE_MEGABYTES = 1
export const MAX_REQUEST_IMAGE_MEGABYTES = 100
export const DEFAULT_WARMUP_THRESHOLD_PERCENT = 10
export const MIN_WARMUP_THRESHOLD_PERCENT = 0
export const MAX_WARMUP_THRESHOLD_PERCENT = 100
export const DEFAULT_WARMUP_COOLDOWN_MINUTES = 60
export const MIN_WARMUP_COOLDOWN_MINUTES = 1
export const MAX_WARMUP_COOLDOWN_MINUTES = 1440

export const REGION_ENDPOINTS = Object.freeze({
  cn: Object.freeze({
    label: '国内 BigModel',
    chatBaseURL: 'https://open.bigmodel.cn/api/coding/paas/v4',
    quotaURL: 'https://open.bigmodel.cn/api/monitor/usage/quota/limit',
  }),
  global: Object.freeze({
    label: '海外 Z.ai',
    chatBaseURL: 'https://api.z.ai/api/coding/paas/v4',
    quotaURL: 'https://api.z.ai/api/monitor/usage/quota/limit',
  }),
})

export const REASONING_EFFORTS = Object.freeze(['low', 'high', 'max'])
export const MODEL_LIMITS = Object.freeze({
  // Match DSH's own capacity contract: any positive safe integer. The UI must
  // use min=1 / step=1 so ordinary values such as 1,000,000 are valid.
  contextMin: 1,
  contextMax: Number.MAX_SAFE_INTEGER,
  outputMin: 1,
  outputMax: Number.MAX_SAFE_INTEGER,
  nameMax: 80,
  descriptionMax: 300,
  idPattern: /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/,
})

/**
 * ZCode's static built-in model rules mark GLM-5.3 as text-only while
 * GLM-5.4 / GLM-5.3-Flash accept multimodal input. DSH 0.4 only forwards
 * 'text' and 'image' to adapters, so only those two are configurable here.
 */
export const KNOWN_MODEL_INPUT_MODALITIES = Object.freeze({
  'glm-5.4': Object.freeze(['text', 'image']),
  'glm-5.3': Object.freeze(['text']),
  'glm-5.3-flash': Object.freeze(['text', 'image']),
})

export function defaultInputModalities(id) {
  const key = typeof id === 'string' ? id.trim().toLowerCase() : ''
  return [...(KNOWN_MODEL_INPUT_MODALITIES[key] ?? ['text'])]
}

/**
 * Built-in model defaults. GLM-5.3 and newer always run with thinking
 * enabled, so each model exposes low / high / max effort. GLM-5.4 supports a
 * native 1M context; the editable model catalog defaults to the full window.
 */
export const MODELS = Object.freeze([
  Object.freeze({
    id: 'glm-5.4',
    name: 'GLM-5.4',
    contextWindow: 1000000,
    maxTokens: 128000,
    efforts: REASONING_EFFORTS,
    defaultEffort: 'max',
    inputModalities: Object.freeze(['text', 'image']),
    description: 'Flagship model · native 1M context · image input',
  }),
  Object.freeze({
    id: 'glm-5.3',
    name: 'GLM-5.3',
    contextWindow: 1000000,
    maxTokens: 128000,
    efforts: REASONING_EFFORTS,
    defaultEffort: 'max',
    inputModalities: Object.freeze(['text']),
    description: 'Coding flagship · 1M context',
  }),
  Object.freeze({
    id: 'glm-5.3-flash',
    name: 'GLM-5.3-Flash',
    contextWindow: 1000000,
    maxTokens: 128000,
    efforts: REASONING_EFFORTS,
    defaultEffort: 'max',
    inputModalities: Object.freeze(['text', 'image']),
    description: 'Fast multimodal model · 1M context · image input',
  }),
])

/** Editable, serializable defaults stored in plugin configuration. */
export const DEFAULT_MODELS = Object.freeze(MODELS.map(model => Object.freeze({
  id: model.id,
  name: model.name,
  description: model.description,
  contextWindow: model.contextWindow,
  maxTokens: model.maxTokens,
  inputModalities: model.inputModalities,
})))

const MODEL_BY_ID = new Map(MODELS.map(model => [model.id, model]))

export function getModel(id) {
  return typeof id === 'string' ? MODEL_BY_ID.get(id) : undefined
}

function clampInteger(value, min, max, fallback) {
  const number = Math.floor(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function normalizeModalities(value) {
  const list = Array.isArray(value) ? value : []
  const result = ['text']
  for (const item of list) {
    const modality = String(item ?? '').trim().toLowerCase()
    if ((modality === 'text' || modality === 'image') && !result.includes(modality)) result.push(modality)
  }
  return result
}

/**
 * Normalize one editable model configuration into a detached object. Invalid
 * values fall back to safe defaults instead of breaking the whole catalog.
 */
export function normalizeModelConfig(raw, { legacyDefaults = false } = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const id = String(source.id ?? '').trim()
  const safeId = MODEL_LIMITS.idPattern.test(id) ? id : `model-${Math.random().toString(36).slice(2, 10)}`
  const name = String(source.name ?? safeId).trim().slice(0, MODEL_LIMITS.nameMax) || safeId
  const description = String(source.description ?? '').trim().slice(0, MODEL_LIMITS.descriptionMax)
  let inputModalities = normalizeModalities(source.inputModalities)
  if (legacyDefaults) {
    const defaults = defaultInputModalities(safeId)
    if (defaults.includes('image') && inputModalities.length === 1 && inputModalities[0] === 'text') {
      inputModalities = defaults
    }
  }
  const contextWindow = clampInteger(source.contextWindow, MODEL_LIMITS.contextMin, MODEL_LIMITS.contextMax, 128000)
  const requestedOutput = clampInteger(source.maxTokens, MODEL_LIMITS.outputMin, MODEL_LIMITS.outputMax, 128000)
  const maxTokens = Math.max(MODEL_LIMITS.outputMin, Math.min(requestedOutput, Math.max(MODEL_LIMITS.outputMin, contextWindow - 1)))
  return {
    id: safeId,
    name,
    description,
    contextWindow,
    maxTokens,
    inputModalities,
  }
}

/** Normalize the stored model list, preserving order and rejecting duplicates. */
export function normalizeModels(raw, { legacyDefaults = false } = {}) {
  const source = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_MODELS
  const seen = new Set()
  const result = []
  for (const item of source) {
    const model = normalizeModelConfig(item, { legacyDefaults })
    if (seen.has(model.id)) continue
    seen.add(model.id)
    result.push(model)
    if (result.length >= MAX_MODELS) break
  }
  return result.length > 0 ? result : DEFAULT_MODELS.map(model => ({ ...model, inputModalities: [...model.inputModalities] }))
}

/** Add the fixed reasoning metadata used by the adapter to a stored model. */
export function toModelDefinition(model) {
  const normalized = normalizeModelConfig(model)
  return {
    ...normalized,
    efforts: REASONING_EFFORTS,
    defaultEffort: 'max',
  }
}

/** Route-owned resize and byte target for one image request. */
export function imageRequestTargetFor(image) {
  const maxDimension = 2048
  const maxBytes = 4 * 1024 * 1024
  const width = Math.max(1, Number(image?.width) || maxDimension)
  const height = Math.max(1, Number(image?.height) || maxDimension)
  const scale = Math.min(1, maxDimension / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    maxImageBytes: maxBytes,
    imageTargetBytes: maxBytes,
  }
}

export function normalizeRegion(value) {
  return value === 'global' ? 'global' : 'cn'
}

export function clampRefreshSeconds(value, fallback = DEFAULT_REFRESH_SECONDS) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(MAX_REFRESH_SECONDS, Math.max(MIN_REFRESH_SECONDS, Math.round(number)))
}

export function chatCompletionsURL(region) {
  return `${REGION_ENDPOINTS[normalizeRegion(region)].chatBaseURL}/chat/completions`
}

export function quotaLimitURL(region) {
  return REGION_ENDPOINTS[normalizeRegion(region)].quotaURL
}

export function credentialRefForAccount(id) {
  return `DSH_ZAI_CODING_PLAN_${String(id).replace(/[^A-Za-z0-9]/g, '').toUpperCase()}`
}

export function createAccountId() {
  return globalThis.crypto.randomUUID().replaceAll('-', '')
}
