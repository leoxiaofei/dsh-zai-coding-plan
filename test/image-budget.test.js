import test from 'node:test'
import assert from 'node:assert/strict'
import { requestImageBudgetFailure, uniqueRetainedImageRefs } from '../lib/image-budget.js'

const image = (id, extra = {}) => ({
  type: 'image',
  attachment: { attachmentId: id, name: `${id}.png`, mediaType: 'image/png', bytes: 10, width: 100, height: 100 },
  ...extra,
})

test('uniqueRetainedImageRefs ignores offloaded images and deduplicates by attachment id', () => {
  const messages = [
    { role: 'user', content: [image('a'), image('b')] },
    { role: 'assistant', content: [{ type: 'text', text: 'ok' }] },
    { role: 'user', content: [image('a'), image('c', { offloaded: true })] },
  ]
  assert.deepEqual(uniqueRetainedImageRefs(messages).map(ref => ref.attachmentId), ['a', 'b'])
})

test('image budget counts occurrences, returns the number to offload, and fits after offloading oldest', () => {
  const messages = [{
    role: 'user',
    content: [image('a'), image('b'), image('a'), image('c')],
  }]
  const versions = new Map([
    ['a', { bytes: 10 }],
    ['b', { bytes: 10 }],
    ['c', { bytes: 10 }],
  ])
  const failure = requestImageBudgetFailure(messages, versions, { representation: 'raw', maxImages: 2 }, '图片超出预算')
  assert.equal(failure.code, 'IMAGE_OFFLOAD_REQUIRED')
  assert.equal(failure.offloadImages, 2)
  assert.match(failure.message, /图片超出预算; 2 more oldest occurrence/)

  messages[0].content[0].offloaded = true
  messages[0].content[2].offloaded = true
  assert.equal(requestImageBudgetFailure(messages, versions, { representation: 'raw', maxImages: 2 }, '图片超出预算'), undefined)
})

test('image budget supports byte limits and quantum-aware offload', () => {
  const messages = [{ role: 'user', content: [image('a'), image('b'), image('c')] }]
  const versions = new Map([
    ['a', { bytes: 10 }],
    ['b', { bytes: 10 }],
    ['c', { bytes: 10 }],
  ])
  const failure = requestImageBudgetFailure(messages, versions, {
    representation: 'base64',
    maxBytes: 40,
    byteQuantum: 8,
  }, '图片超出预算')
  // Three base64 images are 16 bytes each = 48; excess 8. One removal is
  // enough to get back under the byte limit.
  assert.equal(failure.offloadImages, 1)
  assert.equal(requestImageBudgetFailure(messages, versions, { representation: 'base64', maxBytes: 100 }, '图片超出预算'), undefined)
})
