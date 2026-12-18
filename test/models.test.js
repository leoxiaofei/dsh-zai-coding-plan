import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_MODELS, MODEL_LIMITS, defaultInputModalities, normalizeModelConfig, normalizeModels,
} from '../lib/models.js'

test('default model catalog uses 1M context and ZCode-derived input modalities', () => {
  const byId = new Map(DEFAULT_MODELS.map(model => [model.id, model]))
  assert.equal(byId.get('glm-5.4').contextWindow, 1000000)
  assert.deepEqual([...byId.get('glm-5.4').inputModalities], ['text', 'image'])
  assert.deepEqual([...byId.get('glm-5.3').inputModalities], ['text'])
  assert.deepEqual([...byId.get('glm-5.3-flash').inputModalities], ['text', 'image'])
  assert.deepEqual(defaultInputModalities('glm-custom'), ['text'])
})

test('model capacity validation accepts positive safe integers without 1024-step restrictions', () => {
  assert.equal(MODEL_LIMITS.contextMin, 1)
  assert.equal(MODEL_LIMITS.outputMin, 1)
  assert.equal(MODEL_LIMITS.contextMax, Number.MAX_SAFE_INTEGER)
  const normalized = normalizeModelConfig({ id: 'glm-custom', name: 'Custom', contextWindow: 1000000, maxTokens: 128000 })
  assert.equal(normalized.contextWindow, 1000000)
  assert.equal(normalized.maxTokens, 128000)
  assert.equal(normalizeModelConfig({ id: 'glm-custom', name: 'Custom', contextWindow: 1000001, maxTokens: 1 }).maxTokens, 1)
})

test('legacy catalog migration upgrades known multimodal models but respects new edits', () => {
  const legacy = [
    { id: 'glm-5.4', name: 'GLM-5.4', contextWindow: 1000000, maxTokens: 128000, inputModalities: ['text'] },
    { id: 'glm-5.3', name: 'GLM-5.3', contextWindow: 1000000, maxTokens: 128000, inputModalities: ['text'] },
    { id: 'glm-5.3-flash', name: 'Flash', contextWindow: 1000000, maxTokens: 128000, inputModalities: ['text'] },
  ]
  const migrated = normalizeModels(legacy, { legacyDefaults: true })
  assert.deepEqual(migrated.map(model => model.inputModalities), [['text', 'image'], ['text'], ['text', 'image']])

  const explicit = [{ ...legacy[0], inputModalities: ['text'] }]
  assert.deepEqual(normalizeModels(explicit, { legacyDefaults: false })[0].inputModalities, ['text'])
})
