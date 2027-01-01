/** Validation for UI -> Host account commands. */

import {
  MAX_ACCOUNTS, MAX_MODELS, MIN_REFRESH_SECONDS, MAX_REFRESH_SECONDS, MODEL_LIMITS, REGIONS,
  MIN_REQUEST_IMAGE_COUNT, MAX_REQUEST_IMAGE_COUNT,
  MIN_REQUEST_IMAGE_MEGABYTES, MAX_REQUEST_IMAGE_MEGABYTES,
  MIN_WARMUP_THRESHOLD_PERCENT, MAX_WARMUP_THRESHOLD_PERCENT,
  MIN_WARMUP_COOLDOWN_MINUTES, MAX_WARMUP_COOLDOWN_MINUTES,
} from './models.js'

export const DEFAULT_PRIORITY_MINUTES = 30
export const MIN_PRIORITY_MINUTES = 5
export const MAX_PRIORITY_MINUTES = 240

export class CommandError extends Error {
  constructor(message) {
    super(message)
    this.name = 'CommandError'
  }
}

function requireObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CommandError('无效的账号命令')
  return value
}

function cleanName(value) {
  if (typeof value !== 'string') throw new CommandError('账号名称不能为空')
  const name = value.trim().replace(/\s+/g, ' ')
  if (name.length === 0) throw new CommandError('账号名称不能为空')
  if (name.length > 60) throw new CommandError('账号名称不能超过 60 个字符')
  return name
}

function cleanKey(value) {
  if (typeof value !== 'string') throw new CommandError('请输入 API Key')
  const trimmed = value.trim()
  if (trimmed.length === 0) throw new CommandError('请输入 API Key')
  if (/^bearer\s+/i.test(trimmed)) throw new CommandError('只需填写 API Key 本身，不要包含 Bearer 前缀')
  if (!/^[\x21-\x7E]+$/.test(trimmed)) throw new CommandError('API Key 含有不可用的空白或控制字符')
  return trimmed
}

function requireId(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new CommandError('缺少账号 ID')
  return value
}

function cleanModelId(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new CommandError('模型 ID 不能为空')
  const id = value.trim()
  if (id.length > 120) throw new CommandError('模型 ID 不能超过 120 个字符')
  if (!MODEL_LIMITS.idPattern.test(id)) throw new CommandError('模型 ID 只能包含字母、数字、点、下划线、冒号、斜杠和连字符，且必须以字母或数字开头')
  return id
}

function cleanModelName(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new CommandError('模型名称不能为空')
  const name = value.trim().replace(/\s+/g, ' ')
  if (name.length > MODEL_LIMITS.nameMax) throw new CommandError(`模型名称不能超过 ${MODEL_LIMITS.nameMax} 个字符`)
  return name
}

function cleanModelDescription(value) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new CommandError('模型描述必须是文本')
  const description = value.trim()
  if (description.length > MODEL_LIMITS.descriptionMax) {
    throw new CommandError(`模型描述不能超过 ${MODEL_LIMITS.descriptionMax} 个字符`)
  }
  return description
}

function cleanModelNumber(value, label) {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new CommandError(`${label}必须是正整数`)
  }
  return number
}

function cleanModelModalities(value) {
  const list = Array.isArray(value) ? value : []
  const result = ['text']
  for (const item of list) {
    const modality = String(item ?? '').trim().toLowerCase()
    if (modality !== 'text' && modality !== 'image') throw new CommandError('输入类型只支持 text 或 image')
    if (!result.includes(modality)) result.push(modality)
  }
  return result
}

export function parseCommand(raw) {
  const command = requireObject(raw)
  switch (command.kind) {
    case 'add-account':
      return {
        kind: 'add-account',
        name: cleanName(command.name),
        apiKey: cleanKey(command.apiKey),
      }
    case 'update-account': {
      const parsed = { kind: 'update-account', id: requireId(command.id), name: cleanName(command.name) }
      if (typeof command.apiKey === 'string' && command.apiKey.trim() !== '') parsed.apiKey = cleanKey(command.apiKey)
      return parsed
    }
    case 'remove-account':
      return { kind: 'remove-account', id: requireId(command.id) }
    case 'set-account-enabled':
      if (typeof command.enabled !== 'boolean') throw new CommandError('enabled 必须是布尔值')
      return { kind: 'set-account-enabled', id: requireId(command.id), enabled: command.enabled }
    case 'set-account-priority': {
      const id = requireId(command.id)
      let minutes = DEFAULT_PRIORITY_MINUTES
      if (command.minutes !== undefined) {
        minutes = Number(command.minutes)
        if (!Number.isInteger(minutes) || minutes < MIN_PRIORITY_MINUTES || minutes > MAX_PRIORITY_MINUTES) {
          throw new CommandError(`临时优先时长必须在 ${MIN_PRIORITY_MINUTES}–${MAX_PRIORITY_MINUTES} 分钟之间`)
        }
      }
      return { kind: 'set-account-priority', id, minutes }
    }
    case 'clear-account-priority':
      return { kind: 'clear-account-priority', id: requireId(command.id) }
    case 'add-model': {
      const model = {
        id: cleanModelId(command.id),
        name: cleanModelName(command.name),
        description: cleanModelDescription(command.description),
        contextWindow: cleanModelNumber(command.contextWindow, '上下文窗口'),
        maxTokens: cleanModelNumber(command.maxTokens, '最大输出 Token'),
        inputModalities: cleanModelModalities(command.inputModalities),
      }
      if (model.maxTokens >= model.contextWindow) throw new CommandError('最大输出 Token 必须小于上下文窗口')
      return { kind: 'add-model', ...model }
    }
    case 'update-model': {
      const model = {
        id: cleanModelId(command.id),
        name: cleanModelName(command.name),
        description: cleanModelDescription(command.description),
        contextWindow: cleanModelNumber(command.contextWindow, '上下文窗口'),
        maxTokens: cleanModelNumber(command.maxTokens, '最大输出 Token'),
        inputModalities: cleanModelModalities(command.inputModalities),
      }
      if (model.maxTokens >= model.contextWindow) throw new CommandError('最大输出 Token 必须小于上下文窗口')
      return { kind: 'update-model', ...model }
    }
    case 'remove-model':
      return { kind: 'remove-model', id: cleanModelId(command.id) }
    case 'set-region':
      if (!REGIONS.includes(command.region)) throw new CommandError('服务区域必须是 cn 或 global')
      return { kind: 'set-region', region: command.region }
    case 'set-refresh-seconds': {
      const number = Number(command.seconds)
      if (!Number.isInteger(number) || number < MIN_REFRESH_SECONDS || number > MAX_REFRESH_SECONDS) {
        throw new CommandError(`自动刷新间隔必须在 ${MIN_REFRESH_SECONDS}–${MAX_REFRESH_SECONDS} 秒之间`)
      }
      return { kind: 'set-refresh-seconds', seconds: number }
    }
    case 'set-image-limits': {
      const maxImages = Number(command.maxImages)
      if (!Number.isInteger(maxImages) || maxImages < MIN_REQUEST_IMAGE_COUNT || maxImages > MAX_REQUEST_IMAGE_COUNT) {
        throw new CommandError(`单次请求最多图片数必须在 ${MIN_REQUEST_IMAGE_COUNT}–${MAX_REQUEST_IMAGE_COUNT} 之间`)
      }
      const maxMegabytes = Number(command.maxMegabytes)
      if (!Number.isInteger(maxMegabytes) || maxMegabytes < MIN_REQUEST_IMAGE_MEGABYTES || maxMegabytes > MAX_REQUEST_IMAGE_MEGABYTES) {
        throw new CommandError(`图片总大小上限必须在 ${MIN_REQUEST_IMAGE_MEGABYTES}–${MAX_REQUEST_IMAGE_MEGABYTES} MB 之间`)
      }
      return { kind: 'set-image-limits', maxImages, maxMegabytes }
    }
    case 'set-warmup-config': {
      if (typeof command.enabled !== 'boolean') throw new CommandError('预热开关必须是布尔值')
      const thresholdPercent = Number(command.thresholdPercent)
      if (!Number.isInteger(thresholdPercent) || thresholdPercent < MIN_WARMUP_THRESHOLD_PERCENT || thresholdPercent > MAX_WARMUP_THRESHOLD_PERCENT) {
        throw new CommandError(`预热触发阈值必须在 ${MIN_WARMUP_THRESHOLD_PERCENT}–${MAX_WARMUP_THRESHOLD_PERCENT}% 之间`)
      }
      const cooldownMinutes = Number(command.cooldownMinutes)
      if (!Number.isInteger(cooldownMinutes) || cooldownMinutes < MIN_WARMUP_COOLDOWN_MINUTES || cooldownMinutes > MAX_WARMUP_COOLDOWN_MINUTES) {
        throw new CommandError(`预热冷却时间必须在 ${MIN_WARMUP_COOLDOWN_MINUTES}–${MAX_WARMUP_COOLDOWN_MINUTES} 分钟之间`)
      }
      return { kind: 'set-warmup-config', enabled: command.enabled, thresholdPercent, cooldownMinutes }
    }
    case 'refresh':
      return { kind: 'refresh' }
    default:
      throw new CommandError('不支持的账号操作')
  }
}

export function assertAccountLimit(accounts) {
  if (accounts.length >= MAX_ACCOUNTS) throw new CommandError(`最多只能添加 ${MAX_ACCOUNTS} 个账号`)
}

export function assertModelLimit(models) {
  if (models.length >= MAX_MODELS) throw new CommandError(`最多只能配置 ${MAX_MODELS} 个模型`)
}

export { cleanName, cleanKey, cleanModelId }
