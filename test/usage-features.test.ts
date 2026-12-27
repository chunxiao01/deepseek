import assert from 'node:assert/strict'
import { test } from 'vitest'
import { applyEvent } from '../src/services/chat/reply.js'
import { collectUsageSummary, estimateMessageUsageCost, localDateKey, usagePriceTier } from '../src/services/chat/usageStats.js'
import type { AssistantMessage, MessageUsageRecord, Session } from '../src/services/chat/types.js'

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

const sessionOf = (messages: Session['messages']): Session => ({
  id: 's1',
  title: '用量测试',
  createdAt: 1,
  updatedAt: 1,
  rootMessageId: null,
  messages,
})

test('本地用量按每个请求的 usageHistory 汇总，旧消息回退到单条 usage', () => {
  const ts = new Date(2026, 11, 27, 12).getTime()
  const summary = collectUsageSummary([
    sessionOf([
      {
        id: 'u1',
        role: 'user',
        content: 'hi',
        files: [],
        createdAt: ts,
        parentId: null,
      },
      assistant({
        createdAt: ts,
        usageHistory: [
          usage({ requestedAt: ts, input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 10 }),
          usage({ requestedAt: ts, input_tokens: 200, cache_read_input_tokens: 2000, output_tokens: 20 }),
        ],
      }),
      assistant({
        id: 'a2',
        createdAt: ts,
        usage: usage({ input_tokens: 50, cache_read_input_tokens: 500, output_tokens: 5 }),
      }),
    ]),
  ])

  assert.deepEqual(summary.totals, {
    cacheHitInput: 3500,
    cacheMissInput: 350,
    output: 35,
    requests: 3,
  })
  assert.equal(summary.days.length, 1)
  assert.equal(summary.days[0]?.date, localDateKey(ts))
  assert.equal(summary.days[0]?.requests, 3)
})

test('续写保留前一次请求的最终 usage，并追加第二次请求记录', () => {
  const firstStart = usage({ output_tokens: 0 })
  const firstFinal = usage({ output_tokens: 12 })
  const secondStart = usage({ input_tokens: 300, cache_read_input_tokens: 3000, output_tokens: 0 })
  const secondFinal = usage({ input_tokens: 300, cache_read_input_tokens: 3000, output_tokens: 18 })
  // message_start / message_delta 的测试输入可以不受严格 SSE 类型约束
  const apply = (message: AssistantMessage, event: unknown, now: number) =>
    applyEvent(message, event as Parameters<typeof applyEvent>[1], now, new Map())

  let reply = assistant({ status: 'pending', blocks: [], usageHistory: undefined, usage: undefined })
  reply = apply(reply, { type: 'message_start', message: { id: 'm1', model: 'deepseek-flash', usage: firstStart } }, 100)
  reply = apply(reply, { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: firstFinal }, 110)
  assert.equal(reply.usage?.output_tokens, 12)
  assert.equal(reply.usageHistory?.length, 1)
  assert.equal(reply.usageHistory?.[0]?.output_tokens, 12)
  assert.equal(reply.usageHistory?.[0]?.requestedAt, 100)

  reply = apply(reply, { type: 'message_start', message: { id: 'm2', model: 'deepseek-flash', usage: secondStart } }, 200)
  reply = apply(reply, { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: secondFinal }, 210)

  assert.equal(reply.usage?.output_tokens, 18)
  assert.equal(reply.usageHistory?.length, 2)
  assert.equal(reply.usageHistory?.[0]?.output_tokens, 12)
  assert.equal(reply.usageHistory?.[1]?.output_tokens, 18)
  assert.equal(reply.usageHistory?.[1]?.requestedAt, 200)
})

test('本轮费用按北京时间的空闲/高峰价目估算', () => {
  // 2026-12-25 周五 10:00（北京时间）为高峰，2026-12-26 周六同一时间为空闲。
  const peakAt = Date.UTC(2026, 11, 25, 2, 0)
  const idleAt = Date.UTC(2026, 11, 26, 2, 0)
  assert.equal(usagePriceTier(peakAt), 'peak')
  assert.equal(usagePriceTier(idleAt), 'idle')

  const peak = estimateMessageUsageCost(
    assistant({
      createdAt: peakAt,
      usage: usage({ requestedAt: peakAt, input_tokens: 1_000_000, cache_read_input_tokens: 1_000_000, output_tokens: 1_000_000 }),
    })
  )
  assert.ok(peak)
  assert.equal(peak.tier, 'peak')
  assert.equal(peak.totalCost, 10.04)

  const idle = estimateMessageUsageCost(
    assistant({
      createdAt: idleAt,
      usage: usage({ requestedAt: idleAt, input_tokens: 1_000_000, cache_read_input_tokens: 1_000_000, output_tokens: 1_000_000 }),
    })
  )
  assert.ok(idle)
  assert.equal(idle.tier, 'idle')
  assert.equal(idle.totalCost, 5.02)
})

test('切换模型后按该模型价目估算，未知模型只标记为未定价而不套用 Flash 价格', () => {
  const peakAt = Date.UTC(2026, 11, 25, 2, 0)
  const pro = estimateMessageUsageCost(
    assistant({
      model: 'deepseek-v4-pro',
      createdAt: peakAt,
      usage: usage({
        requestedAt: peakAt,
        input_tokens: 1_000_000,
        cache_read_input_tokens: 1_000_000,
        output_tokens: 1_000_000,
      }),
    })
  )
  assert.ok(pro)
  assert.equal(pro.priced, true)
  assert.equal(pro.totalCost, 36.3)

  const unknown = estimateMessageUsageCost(
    assistant({
      model: 'deepseek-next-preview',
      createdAt: peakAt,
      usage: usage({ requestedAt: peakAt }),
    })
  )
  assert.ok(unknown)
  assert.equal(unknown.priced, false)
  assert.equal(unknown.totalCost, 0)
})
