import test from 'node:test'
import assert from 'node:assert/strict'
import { CommandError, parseCommand } from '../lib/commands.js'

test('parses valid commands and normalizes whitespace', () => {
  assert.deepEqual(parseCommand({ kind: 'add-account', name: '  Work   account ', apiKey: ' abc.def ' }), {
    kind: 'add-account', name: 'Work account', apiKey: 'abc.def',
  })
  assert.deepEqual(parseCommand({ kind: 'update-account', id: 'x', name: 'New', apiKey: '' }), {
    kind: 'update-account', id: 'x', name: 'New',
  })
  assert.deepEqual(parseCommand({ kind: 'update-account', id: 'x', name: 'New', apiKey: 'k' }), {
    kind: 'update-account', id: 'x', name: 'New', apiKey: 'k',
  })
  assert.deepEqual(parseCommand({ kind: 'set-refresh-seconds', seconds: 60 }), { kind: 'set-refresh-seconds', seconds: 60 })
  assert.deepEqual(parseCommand({ kind: 'set-account-priority', id: 'x' }), { kind: 'set-account-priority', id: 'x', minutes: 30 })
  assert.deepEqual(parseCommand({ kind: 'set-account-priority', id: 'x', minutes: 60 }), { kind: 'set-account-priority', id: 'x', minutes: 60 })
  assert.deepEqual(parseCommand({ kind: 'clear-account-priority', id: 'x' }), { kind: 'clear-account-priority', id: 'x' })
  assert.deepEqual(parseCommand({
    kind: 'add-model', id: 'glm-custom', name: 'Custom', description: 'desc',
    contextWindow: 2000000, maxTokens: 64000, inputModalities: ['text', 'image'],
  }), {
    kind: 'add-model', id: 'glm-custom', name: 'Custom', description: 'desc',
    contextWindow: 2000000, maxTokens: 64000, inputModalities: ['text', 'image'],
  })
  assert.deepEqual(parseCommand({
    kind: 'update-model', id: 'glm-custom', name: 'Custom 2', contextWindow: 1000000, maxTokens: 32000,
    inputModalities: ['image'],
  }), {
    kind: 'update-model', id: 'glm-custom', name: 'Custom 2', description: '',
    contextWindow: 1000000, maxTokens: 32000, inputModalities: ['text', 'image'],
  })
  assert.deepEqual(parseCommand({
    kind: 'update-model', id: 'glm-edge', name: 'Edge', contextWindow: 1000, maxTokens: 128,
    inputModalities: ['text'],
  }), {
    kind: 'update-model', id: 'glm-edge', name: 'Edge', description: '',
    contextWindow: 1000, maxTokens: 128, inputModalities: ['text'],
  })
  assert.deepEqual(parseCommand({ kind: 'remove-model', id: 'glm-custom' }), { kind: 'remove-model', id: 'glm-custom' })
  assert.deepEqual(parseCommand({ kind: 'set-image-limits', maxImages: 12, maxMegabytes: 30 }), {
    kind: 'set-image-limits', maxImages: 12, maxMegabytes: 30,
  })
  assert.deepEqual(parseCommand({ kind: 'set-warmup-config', enabled: true, thresholdPercent: 15, cooldownMinutes: 30 }), {
    kind: 'set-warmup-config', enabled: true, thresholdPercent: 15, cooldownMinutes: 30,
  })
  assert.deepEqual(parseCommand({ kind: 'refresh' }), { kind: 'refresh' })
})

test('rejects invalid commands and API keys with actionable errors', () => {
  assert.throws(() => parseCommand({ kind: 'add-account', name: '', apiKey: 'x' }), /名称不能为空/)
  assert.throws(() => parseCommand({ kind: 'add-account', name: 'A', apiKey: 'Bearer abc' }), /Bearer/)
  assert.throws(() => parseCommand({ kind: 'add-account', name: 'A', apiKey: 'a b' }), /空白/)
  assert.throws(() => parseCommand({ kind: 'add-account', name: 'A', apiKey: '' }), /请输入 API Key/)
  assert.throws(() => parseCommand({ kind: 'remove-account', id: '' }), CommandError)
  assert.throws(() => parseCommand({ kind: 'set-region', region: 'eu' }), /cn 或 global/)
  assert.throws(() => parseCommand({ kind: 'set-refresh-seconds', seconds: 2 }), /15–3600/)
  assert.throws(() => parseCommand({ kind: 'set-account-priority', id: 'x', minutes: 2 }), /5–240/)
  assert.throws(() => parseCommand({ kind: 'set-account-priority', id: 'x', minutes: 999 }), /5–240/)
  assert.throws(() => parseCommand({ kind: 'clear-account-priority', id: '' }), CommandError)
  assert.throws(() => parseCommand({ kind: 'add-model', id: 'bad id', name: 'X', contextWindow: 1000000, maxTokens: 128000 }), /模型 ID/)
  assert.throws(() => parseCommand({ kind: 'add-model', id: 'x', name: 'X', contextWindow: 0, maxTokens: 1 }), /正整数/)
  assert.throws(() => parseCommand({ kind: 'add-model', id: 'x', name: 'X', contextWindow: -5, maxTokens: 1 }), /正整数/)
  assert.throws(() => parseCommand({ kind: 'add-model', id: 'x', name: 'X', contextWindow: 1000.5, maxTokens: 1 }), /正整数/)
  assert.throws(() => parseCommand({ kind: 'add-model', id: 'x', name: 'X', contextWindow: Number.MAX_SAFE_INTEGER + 1, maxTokens: 1 }), /正整数/)
  assert.throws(() => parseCommand({ kind: 'add-model', id: 'x', name: 'X', contextWindow: 1000000, maxTokens: 0 }), /正整数/)
  assert.throws(() => parseCommand({ kind: 'add-model', id: 'x', name: 'X', contextWindow: 1000000, maxTokens: 1000000 }), /小于上下文窗口/)
  assert.throws(() => parseCommand({ kind: 'add-model', id: 'x', name: 'X', contextWindow: 1000000, maxTokens: 128000, inputModalities: ['audio'] }), /输入类型/)
  assert.throws(() => parseCommand({ kind: 'set-image-limits', maxImages: 0, maxMegabytes: 20 }), /1–50/)
  assert.throws(() => parseCommand({ kind: 'set-image-limits', maxImages: 51, maxMegabytes: 20 }), /1–50/)
  assert.throws(() => parseCommand({ kind: 'set-image-limits', maxImages: 20, maxMegabytes: 0 }), /1–100 MB/)
  assert.throws(() => parseCommand({ kind: 'set-image-limits', maxImages: 20, maxMegabytes: 101 }), /1–100 MB/)
  assert.throws(() => parseCommand({ kind: 'set-warmup-config', enabled: 'yes', thresholdPercent: 10, cooldownMinutes: 60 }), /布尔值/)
  assert.throws(() => parseCommand({ kind: 'set-warmup-config', enabled: true, thresholdPercent: -1, cooldownMinutes: 60 }), /0–100/)
  assert.throws(() => parseCommand({ kind: 'set-warmup-config', enabled: true, thresholdPercent: 101, cooldownMinutes: 60 }), /0–100/)
  assert.throws(() => parseCommand({ kind: 'set-warmup-config', enabled: true, thresholdPercent: 10, cooldownMinutes: 0 }), /1–1440/)
  assert.throws(() => parseCommand({ kind: 'nope' }), /不支持/)
  assert.throws(() => parseCommand(null), CommandError)
})
