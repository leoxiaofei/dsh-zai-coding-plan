import test from 'node:test'
import assert from 'node:assert/strict'
import {
  OpenAiTranslator, SseParser, buildChatRequest, classifyHttpFailure, classifyThrownError,
  mapUsage, parseSseText, translateJsonCompletion, translateSseEvents, translateSseText,
  toOpenAiMessages,
} from '../lib/wire.js'
import { getModel } from '../lib/models.js'

const model = getModel('glm-5.4')

function collect(iterable) {
  return Array.from(iterable)
}

test('maps DSH messages and tools to a Chat Completions request', () => {
  const options = {
    provider: 'zai-coding-plan', model: 'glm-5.4',
    system: 'You are helpful.',
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'Read a file' }] },
      {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'Need the file first.' },
          { type: 'text', text: 'Sure.' },
          { type: 'tool-call', id: 'call_1', name: 'read_file', arguments: '{"path":"a.txt"}' },
        ],
      },
      { role: 'tool', toolCallId: 'call_1', content: [{ type: 'text', text: 'hello' }] },
    ],
    tools: [{ name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } }],
    temperature: 0.7,
    stop: ['DONE'],
  }
  const body = buildChatRequest(options, model)
  assert.equal(body.model, 'glm-5.4')
  assert.equal(body.stream, true)
  assert.deepEqual(body.thinking, { type: 'enabled', clear_thinking: false })
  assert.equal(body.reasoning_effort, 'max')
  assert.equal(body.temperature, 0.7)
  assert.deepEqual(body.stop, ['DONE'])
  assert.equal(body.messages[0].role, 'system')
  assert.equal(body.messages[2].role, 'assistant')
  assert.equal(body.messages[2].reasoning_content, 'Need the file first.')
  assert.equal(body.messages[2].tool_calls[0].function.name, 'read_file')
  assert.equal(body.messages[3].role, 'tool')
  assert.equal(body.messages[3].tool_call_id, 'call_1')
  assert.equal(body.tools[0].function.name, 'read_file')
  assert.equal(body.tool_choice, 'auto')
})

test('honors explicit reasoning effort and caps title calls', () => {
  const body = buildChatRequest({ provider: 'zai-coding-plan', model: 'glm-5.3', purpose: 'session-title', messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }] }, getModel('glm-5.3'))
  assert.equal(body.reasoning_effort, 'low')
  assert.ok(body.max_tokens <= 4096)
  assert.throws(() => buildChatRequest({ provider: 'zai-coding-plan', model: 'glm-5.4', reasoningEffort: 'ultra', messages: [] }, model), /不支持/)
})

test('forwards resolved image blocks as OpenAI image_url parts', () => {
  const options = {
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: 'look at this' },
        { type: 'image', attachment: { attachmentId: 'att-1', name: 'a.png' } },
      ],
    }],
  }
  const images = new Map([['att-1', { mediaType: 'image/png', data: 'YWJj' }]])
  const messages = toOpenAiMessages(options, images)
  assert.equal(messages[0].role, 'user')
  assert.deepEqual(messages[0].content[0], { type: 'text', text: 'look at this' })
  assert.deepEqual(messages[0].content[1], { type: 'image_url', image_url: { url: 'data:image/png;base64,YWJj' } })

  const fallback = toOpenAiMessages(options)
  assert.equal(fallback[0].content, 'look at this[image: a.png]')
})

test('SSE parser handles CRLF, comments, event names, multi-line data, and arbitrary boundaries', () => {
  const events = []
  const parser = new SseParser(event => events.push(event))
  for (const piece of [' : keepalive\r\n\r', '\nevent: custom\r\ndata: line1\r', '\ndata: line2\r\n\r\n', 'data: [DONE]\n\n']) {
    parser.feed(piece)
  }
  parser.finish()
  assert.deepEqual(events, [
    { event: 'custom', data: 'line1\nline2' },
    { event: 'message', data: '[DONE]' },
  ])
})

test('translates reasoning, text, final usage, and finish into DSH chunks', () => {
  const text = [
    'data: {"choices":[{"delta":{"reasoning_content":"先想"},"finish_reason":null}]}',
    '',
    'data: {"choices":[{"delta":{"content":"答案"},"finish_reason":"stop"}],"usage":{"prompt_tokens":20,"completion_tokens":7,"total_tokens":27,"prompt_tokens_details":{"cached_tokens":5},"completion_tokens_details":{"reasoning_tokens":3}}}',
    '',
    'data: [DONE]',
    '',
  ].join('\n')
  const chunks = collect(translateSseText(text, { model: 'glm-5.4' }))
  assert.deepEqual(chunks, [
    { type: 'block-start', index: 0, blockType: 'reasoning' },
    { type: 'reasoning-delta', index: 0, text: '先想' },
    { type: 'block-start', index: 1, blockType: 'text' },
    { type: 'text-delta', index: 1, text: '答案' },
    { type: 'block-end', index: 0, block: { type: 'reasoning', text: '先想' } },
    { type: 'block-end', index: 1, block: { type: 'text', text: '答案' } },
    { type: 'usage', usage: { inputTokens: 15, outputTokens: 7, totalTokens: 27, cacheReadTokens: 5, reasoningTokens: 3 } },
    { type: 'finish', reason: { kind: 'stop' } },
  ])
})

test('streams fragmented tool calls with stable ids and assembled arguments', () => {
  const events = parseSseText([
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"read_file","arguments":""}}]},"finish_reason":null}]}',
    '',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"path\\":"}}]},"finish_reason":null}]}',
    '',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"a.txt\\"}"}}]},"finish_reason":"tool_calls"}]}',
    '',
    'data: [DONE]',
    '',
  ].join('\n'))
  const chunks = collect(translateSseEvents(events, { model: 'glm-5.4' }))
  assert.equal(chunks[0].type, 'block-start')
  assert.equal(chunks[0].blockType, 'tool-call')
  assert.equal(chunks[1].type, 'tool-call-delta')
  assert.equal(chunks[1].id, 'call_1')
  assert.equal(chunks[1].name, 'read_file')
  assert.equal(chunks[1].argumentsDelta, '')
  const args = chunks.filter(chunk => chunk.type === 'tool-call-delta').map(chunk => chunk.argumentsDelta).join('')
  assert.equal(args, '{"path":"a.txt"}')
  const end = chunks.find(chunk => chunk.type === 'block-end')
  assert.deepEqual(end, { type: 'block-end', index: 0, block: { type: 'tool-call', id: 'call_1', name: 'read_file', arguments: '{"path":"a.txt"}' } })
  assert.deepEqual(chunks.at(-1), { type: 'finish', reason: { kind: 'tool-calls' } })
})

test('tool name arriving after the first delta is forwarded in a later delta', () => {
  const chunks = collect(translateSseText([
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c","function":{"arguments":"{}"}}]}}]}',
    '',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"ping"}}]}}]}',
    '',
    'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}',
    '',
    'data: [DONE]',
    '',
  ].join('\n')))
  const named = chunks.find(chunk => chunk.type === 'tool-call-delta' && chunk.name === 'ping')
  assert.ok(named)
  assert.equal(chunks.find(chunk => chunk.type === 'block-end').block.name, 'ping')
})

test('empty completed responses become EMPTY_RESPONSE and truncated streams become STREAM_CLOSED', () => {
  const empty = collect(translateSseText('data: {"choices":[{"delta":{"content":""},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'))
  assert.equal(empty.at(-1).type, 'finish')
  assert.equal(empty.at(-1).reason.kind, 'error')
  assert.equal(empty.at(-1).reason.failure.code, 'EMPTY_RESPONSE')
  const truncated = collect(translateSseText('data: {"choices":[{"delta":{"content":"部分"},"finish_reason":null}]}\n\n'))
  assert.equal(truncated.at(-1).reason.failure.code, 'STREAM_CLOSED')
})

test('translates a non-streaming completion JSON body', () => {
  const chunks = collect(translateJsonCompletion({
    choices: [{
      finish_reason: 'tool_calls',
      message: {
        reasoning_content: 'plan',
        content: '',
        tool_calls: [{ id: 'call_9', type: 'function', function: { name: 'lookup', arguments: '{"q":"x"}' } }],
      },
    }],
    usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
  }))
  assert.equal(chunks[0].blockType, 'reasoning')
  assert.ok(chunks.some(chunk => chunk.type === 'tool-call-delta' && chunk.name === 'lookup' && chunk.id === 'call_9'))
  assert.equal(chunks.at(-2).type, 'usage')
  assert.deepEqual(chunks.at(-1), { type: 'finish', reason: { kind: 'tool-calls' } })
})

test('maps usage counters and classifies HTTP / thrown failures', () => {
  assert.deepEqual(mapUsage({ prompt_tokens: 100, completion_tokens: 30, total_tokens: 130, prompt_tokens_details: { cached_tokens: 40 } }), {
    inputTokens: 60, outputTokens: 30, totalTokens: 130, cacheReadTokens: 40,
  })
  assert.equal(classifyHttpFailure(401, '{"error":{"message":"bad key"}}').code, 'AUTH')
  assert.equal(classifyHttpFailure(429, '{"error":{"message":"Too many requests"}}').code, 'RATE_LIMIT')
  assert.equal(classifyHttpFailure(429, '{"msg":"余额不足"}').code, 'QUOTA')
  assert.equal(classifyHttpFailure(429, '{"error":{"code":"1308","message":"已达到 5 小时的使用上限"}}').code, 'QUOTA')
  assert.equal(classifyHttpFailure(429, '{"error":{"code":"1310","message":"您已达到每周/每月使用上限"}}').code, 'QUOTA')
  assert.equal(classifyHttpFailure(429, '{"error":{"code":"1113","message":"您的账户已欠费，请充值后重试"}}').code, 'QUOTA')
  assert.equal(classifyHttpFailure(429, '{"error":{"code":"1302","message":"您的账户已达到速率限制"}}').code, 'RATE_LIMIT')
  assert.equal(classifyHttpFailure(429, '{"error":{"code":"1305","message":"该模型当前访问量过大"}}').code, 'RATE_LIMIT')
  assert.equal(classifyHttpFailure(500, '{"error":{"code":"1200","message":"API 调用失败"}}').code, 'SERVER')
  assert.equal(classifyHttpFailure(400, '{"error":{"message":"maximum context length exceeded"}}').code, 'CONTEXT_WINDOW_EXCEEDED')
  assert.equal(classifyHttpFailure(400, '{"error":{"message":"bad schema"}}').code, 'INVALID_REQUEST')
  assert.equal(classifyHttpFailure(502, 'bad gateway').code, 'SERVER')
  const limited = classifyHttpFailure(429, '{}', new Headers({ 'retry-after': '2' }))
  assert.equal(limited.providerRetryAfterMs, 2000)
  assert.equal(classifyThrownError(Object.assign(new Error('boom'), { name: 'TypeError', cause: { code: 'ECONNREFUSED' } })).failure.code, 'TRANSPORT')
  assert.equal(classifyThrownError(Object.assign(new Error('aborted'), { name: 'AbortError' }), { aborted: true }).aborted, true)
})
