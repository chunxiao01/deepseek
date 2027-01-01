import assert from 'node:assert/strict'
import { test } from 'vitest'
import { applyEvent, settleReply } from '../src/services/chat/reply.js'
import {
  buildUsageChartBuckets,
  getConversationStats,
  getReplyPerformanceStats,
  localDateKey,
  type UsageDay,
} from '../src/services/chat/usageStats.js'
import type { AssistantMessage, MessageUsageRecord } from '../src/services/chat/types.js'

const usage = (patch: Partial<MessageUsageRecord> = {}): MessageUsageRecord => ({
  input_tokens: 100,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 1000,
  output_tokens: 10,
  ...patch,
})

const assistant = (patch: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id: 'a1',
  role: 'assistant',
  createdAt: 1,
  parentId: 'u1',
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [],
  ...patch,
})

const apply = (
  reply: AssistantMessage,
  event: unknown,
  now: number,
  startedAt = now,
  indexes = new Map<number, number>()
) =>
  applyEvent(
    reply,
    event as Parameters<typeof applyEvent>[1],
    now,
    indexes,
    startedAt
  )

const messageStart = (output = 0) => ({
  type: 'message_start',
  message: { id: 'm1', model: 'deepseek-flash', usage: usage({ output_tokens: output }) },
})

const messageDelta = (output: number) => ({
  type: 'message_delta',
  delta: { stop_reason: 'end_turn', stop_sequence: null },
  usage: usage({ output_tokens: output }),
})

test('流式事件记录模型请求、首 token、输出 token 与工具调用耗时', () => {
  let reply = assistant({ status: 'pending', blocks: [] })
  reply = apply(reply, messageStart(), 1000, 1000)
  reply = apply(
    reply,
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'server_tool_use', id: 'call_1', name: 'web_search', input: {} },
    },
    1010,
    1000
  )
  reply = apply(
    reply,
    {
      type: 'content_block_start',
      index: 1,
      content_block: { type: 'web_search_tool_result', tool_use_id: 'call_1', content: [] },
    },
    1250,
    1000
  )
  reply = apply(
    reply,
    { type: 'content_block_start', index: 2, content_block: { type: 'text', text: '' } },
    1260,
    1000
  )
  reply = apply(reply, messageDelta(50), 1400, 1000)
  reply = apply(reply, { type: 'message_stop' }, 1410, 1000)

  assert.deepEqual(reply.requestTimings, [
    { startedAt: 1000, firstTokenAt: 1010, finishedAt: 1410, outputTokens: 50 },
  ])
  assert.deepEqual(reply.toolTimings, [{ id: 'call_1', startedAt: 1010, finishedAt: 1250 }])
  const stats = getReplyPerformanceStats(reply)
  assert.equal(stats.modelDurationMs, 410)
  assert.equal(stats.toolDurationMs, 240)
  assert.equal(stats.averageTtftMs, 10)
  assert.equal(stats.outputTokensPerSecond, 125)
})

test('续写分别保留每次模型请求的计时并按总输出计算速度', () => {
  let reply = assistant({ status: 'pending', blocks: [] })
  reply = apply(reply, messageStart(), 1000, 900)
  reply = apply(
    reply,
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    1010,
    900
  )
  reply = apply(reply, messageDelta(20), 1100, 900)
  reply = apply(reply, { type: 'message_stop' }, 1110, 900)

  reply = apply(reply, messageStart(), 2000, 1800)
  reply = apply(
    reply,
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    2010,
    1800
  )
  reply = apply(reply, messageDelta(30), 2200, 1800)
  reply = apply(reply, { type: 'message_stop' }, 2210, 1800)

  assert.deepEqual(reply.requestTimings, [
    { startedAt: 900, firstTokenAt: 1010, finishedAt: 1110, outputTokens: 20 },
    { startedAt: 1800, firstTokenAt: 2010, finishedAt: 2210, outputTokens: 30 },
  ])
  const stats = getReplyPerformanceStats(reply)
  assert.equal(stats.modelDurationMs, 620)
  assert.equal(stats.toolDurationMs, 0)
  assert.equal(stats.averageTtftMs, 160)
  assert.equal(stats.outputTokensPerSecond, (50 * 1000) / 300)
})

test('停止回复会关闭尚未结束的模型与工具计时', () => {
  let reply = assistant({ status: 'pending', blocks: [] })
  reply = apply(reply, messageStart(), 1000, 980)
  reply = apply(
    reply,
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'server_tool_use', id: 'call_1', name: 'web_search', input: {} },
    },
    1010,
    980
  )
  reply = settleReply(reply, 'stopped', 1500)

  assert.equal(reply.requestTimings?.[0]?.finishedAt, 1500)
  assert.equal(reply.toolTimings?.[0]?.finishedAt, 1500)
  assert.equal(getReplyPerformanceStats(reply).modelDurationMs, 520)
  assert.equal(getReplyPerformanceStats(reply).toolDurationMs, 490)
})

test('会话统计只计入当前消息列表，并汇总轮、步、耗时、TTFT 与 TPS', () => {
  const timed = assistant({
    blocks: [{ type: 'server_tool_use', id: 'tool_1' } as unknown as AssistantMessage['blocks'][number]],
    usageHistory: [usage({ output_tokens: 200 }), usage({ output_tokens: 300 })],
    requestTimings: [
      { startedAt: 1000, firstTokenAt: 1100, finishedAt: 2000, outputTokens: 200 },
      { startedAt: 3000, firstTokenAt: 3200, finishedAt: 4000, outputTokens: 300 },
    ],
    toolTimings: [{ id: 'tool_1', startedAt: 1200, finishedAt: 1450 }],
  })
  const stats = getConversationStats([
    { id: 'u1', role: 'user', content: 'question', files: [], createdAt: 1, parentId: null },
    timed,
  ])
  assert.deepEqual(stats, {
    rounds: 1,
    steps: 3,
    modelDurationMs: 2000,
    toolDurationMs: 250,
    averageTtftMs: 150,
    outputTokensPerSecond: (500 * 1000) / 1700,
  })
})

test('旧消息、导入历史和缺失的工具计时不会被当成 0', () => {
  const old = assistant({ usage: usage({ output_tokens: 10 }) })
  assert.deepEqual(getReplyPerformanceStats(old), {
    modelDurationMs: null,
    toolDurationMs: 0,
    averageTtftMs: null,
    outputTokensPerSecond: null,
  })
  assert.deepEqual(
    getConversationStats([
      { id: 'u1', role: 'user', content: 'old', files: [], createdAt: 1, parentId: null },
      old,
    ]),
    {
      rounds: 1,
      steps: 1,
      modelDurationMs: null,
      toolDurationMs: 0,
      averageTtftMs: null,
      outputTokensPerSecond: null,
    }
  )

  const missingTool = assistant({
    blocks: [{ type: 'server_tool_use', id: 'tool_1' } as unknown as AssistantMessage['blocks'][number]],
    usageHistory: [usage()],
    requestTimings: [{ startedAt: 1, firstTokenAt: 2, finishedAt: 3, outputTokens: 10 }],
  })
  assert.equal(getConversationStats([missingTool]).toolDurationMs, null)

  const unfinished = assistant({
    usageHistory: [usage()],
    requestTimings: [{ startedAt: 1, firstTokenAt: 2 }],
  })
  assert.equal(getConversationStats([unfinished]).modelDurationMs, null)
  assert.equal(getConversationStats([unfinished]).averageTtftMs, null)
  assert.equal(getConversationStats([unfinished]).outputTokensPerSecond, null)
})

const day = (date: number, patch: Partial<UsageDay> = {}): UsageDay => ({
  date: localDateKey(date),
  cacheHitInput: 0,
  cacheMissInput: 0,
  output: 0,
  requests: 0,
  ...patch,
})

test('90 天图表按 3 天聚合为 30 根柱，7/30 天仍按自然日', () => {
  const anchor = new Date(2026, 11, 29, 12)
  const dec23 = new Date(2026, 11, 23, 12).getTime()
  const dec27 = new Date(2026, 11, 27, 12).getTime()
  const dec28 = new Date(2026, 11, 28, 12).getTime()
  const dec29 = new Date(2026, 11, 29, 12).getTime()
  const days = [
    day(dec23, { cacheHitInput: 1, requests: 1 }),
    day(dec27, { cacheHitInput: 10, cacheMissInput: 20, output: 30, requests: 2 }),
    day(dec28, { cacheHitInput: 40, cacheMissInput: 50, output: 60, requests: 3 }),
    day(dec29, { cacheHitInput: 70, cacheMissInput: 80, output: 90, requests: 4 }),
  ]

  const week = buildUsageChartBuckets(days, 7, anchor)
  assert.equal(week.length, 7)
  assert.equal(week[0]?.startDate, localDateKey(dec23))
  assert.equal(week[0]?.endDate, localDateKey(dec23))
  assert.equal(week[0]?.cacheHitInput, 1)
  assert.equal(week[6]?.startDate, localDateKey(dec29))
  assert.equal(week[6]?.output, 90)

  const month = buildUsageChartBuckets(days, 30, anchor)
  assert.equal(month.length, 30)
  assert.ok(month.every((bucket) => bucket.startDate === bucket.endDate))

  const quarter = buildUsageChartBuckets(days, 90, anchor)
  assert.equal(quarter.length, 30)
  assert.ok(quarter.every((bucket) => bucket.startTimestamp < bucket.endTimestamp))
  const last = quarter.at(-1)
  assert.equal(last?.startDate, localDateKey(dec27))
  assert.equal(last?.endDate, localDateKey(dec29))
  assert.deepEqual(
    {
      cacheHitInput: last?.cacheHitInput,
      cacheMissInput: last?.cacheMissInput,
      output: last?.output,
      requests: last?.requests,
    },
    { cacheHitInput: 120, cacheMissInput: 150, output: 180, requests: 9 }
  )
  assert.equal(
    quarter.reduce((total, bucket) => total + bucket.cacheHitInput, 0),
    121
  )
  assert.equal(quarter[0]?.startDate, localDateKey(new Date(2026, 9, 1).getTime()))
  assert.equal(quarter[0]?.endDate, localDateKey(new Date(2026, 9, 3).getTime()))
})
