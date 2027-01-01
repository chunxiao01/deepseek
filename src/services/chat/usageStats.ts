import * as db from '@/services/storage/chatDb'
import type {
  AssistantMessage,
  Message,
  MessageUsageRecord,
  Session,
} from './types.js'

export type UsageTotals = {
  cacheHitInput: number
  cacheMissInput: number
  output: number
  requests: number
}

export type UsageDay = UsageTotals & { date: string }

export type UsageSummary = {
  totals: UsageTotals
  days: UsageDay[]
}

export const emptyUsageTotals = (): UsageTotals => ({
  cacheHitInput: 0,
  cacheMissInput: 0,
  output: 0,
  requests: 0,
})

const addUsage = (totals: UsageTotals, usage: MessageUsageRecord) => {
  totals.cacheHitInput += usage.cache_read_input_tokens
  totals.cacheMissInput += usage.input_tokens + usage.cache_creation_input_tokens
  totals.output += usage.output_tokens
  totals.requests += 1
}

/** 单条回复的每次请求用量；旧数据只有 usage 时退回单条记录。 */
export const messageUsageRecords = (message: AssistantMessage): MessageUsageRecord[] => {
  if (message.usageHistory?.length) {
    return message.usageHistory
  }
  return message.usage ? [{ ...message.usage, requestedAt: message.createdAt }] : []
}

/** 本地时区的日期键 YYYY-MM-DD，用作每天的统计桶。 */
export const localDateKey = (timestamp: number) => {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** 汇总全部会话的本地服务端 usage；每个请求只计一次，包含所有分支实际产生的调用。 */
export const collectUsageSummary = (sessions: Iterable<Session>): UsageSummary => {
  const totals = emptyUsageTotals()
  const days = new Map<string, UsageDay>()
  for (const session of sessions) {
    for (const message of session.messages) {
      if (message.role !== 'assistant') {
        continue
      }
      const records = messageUsageRecords(message)
      const inherited = Math.min(message.usageInheritedCount ?? 0, records.length)
      // 分支复制来的旧请求仍保留在消息里用于上下文和本轮明细，但不能再算一次总用量。
      for (const record of records.slice(inherited)) {
        const key = localDateKey(record.requestedAt ?? message.createdAt)
        const day = days.get(key) ?? { ...emptyUsageTotals(), date: key }
        addUsage(totals, record)
        addUsage(day, record)
        days.set(key, day)
      }
    }
  }
  return { totals, days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)) }
}

/** 打开用量面板时读取全部会话；优先用内存里更新、尚未落盘的会话。 */
export const loadUsageSummary = async (
  cached: Record<string, Session>
): Promise<UsageSummary> => {
  const stored = await db.loadAllSessions()
  const byId = new Map(stored.map((session) => [session.id, session]))
  for (const [id, session] of Object.entries(cached)) {
    byId.set(id, session)
  }
  return collectUsageSummary(byId.values())
}

export type UsagePriceTier = 'peak' | 'idle'
export type UsagePrice = { cacheHitInput: number; cacheMissInput: number; output: number }
export type UsagePriceTable = Record<UsagePriceTier, UsagePrice>

/** deepseek-flash 官方每百万 tokens 单价（人民币）。 */
export const DEEPSEEK_FLASH_PRICES: UsagePriceTable = {
  idle: { cacheHitInput: 0.02, cacheMissInput: 1, output: 4 },
  peak: { cacheHitInput: 0.04, cacheMissInput: 2, output: 8 },
}

/** deepseek-v4-pro 官方每百万 tokens 单价（人民币）。 */
export const DEEPSEEK_V4_PRO_PRICES: UsagePriceTable = {
  idle: { cacheHitInput: 0.15, cacheMissInput: 4.5, output: 13.5 },
  peak: { cacheHitInput: 0.3, cacheMissInput: 9, output: 27 },
}

const MODEL_USAGE_PRICES: Record<string, UsagePriceTable> = {
  'deepseek-flash': DEEPSEEK_FLASH_PRICES,
  'deepseek-v4-pro': DEEPSEEK_V4_PRO_PRICES,
}

export const usagePriceTableForModel = (
  model: string | null | undefined
): UsagePriceTable | undefined => (model && MODEL_USAGE_PRICES[model]) || undefined

/**
 * 判断请求时间属于高峰还是空闲时段。
 * 官方规则按北京时间：周一至周五 9:00–12:00、14:00–18:00 为高峰，其余（含周末）为空闲。
 * 法定节假日/调休日历未接入，只能按上述常规规则估算。
 */
export const usagePriceTier = (timestamp: number): UsagePriceTier => {
  const beijing = new Date(timestamp + 8 * 60 * 60 * 1000)
  const weekday = beijing.getUTCDay()
  const hour = beijing.getUTCHours()
  const workdayPeak = weekday >= 1 && weekday <= 5 && ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18))
  return workdayPeak ? 'peak' : 'idle'
}

export type MessageUsageCost = {
  totals: UsageTotals
  /** 本轮各次请求的合计估算费用（人民币） */
  totalCost: number
  costs: UsagePrice
  /** 是否找到了该模型的本地价目；新增模型没有价目时只显示 Token 用量 */
  priced: boolean
  /** 各次请求是否同处一个价格时段；跨时段时为 mixed */
  tier: UsagePriceTier | 'mixed'
  /** 最后一次请求的时段，用于展示当前计价口径 */
  latestTier: UsagePriceTier
}

/** 按回复记录的模型当前价目估算一条回复（含续写各次请求）的用量和费用。 */
export const estimateMessageUsageCost = (message: AssistantMessage): MessageUsageCost | null => {
  const records = messageUsageRecords(message)
  if (records.length === 0) {
    return null
  }
  const totals = emptyUsageTotals()
  const costs: UsagePrice = { cacheHitInput: 0, cacheMissInput: 0, output: 0 }
  const priceTable = usagePriceTableForModel(message.model)
  const tiers = new Set<UsagePriceTier>()
  let latestTier: UsagePriceTier = 'idle'
  for (const record of records) {
    latestTier = usagePriceTier(record.requestedAt ?? message.createdAt)
    tiers.add(latestTier)
    addUsage(totals, record)
    if (priceTable) {
      const price = priceTable[latestTier]
      costs.cacheHitInput += (record.cache_read_input_tokens * price.cacheHitInput) / 1_000_000
      costs.cacheMissInput +=
        ((record.input_tokens + record.cache_creation_input_tokens) * price.cacheMissInput) /
        1_000_000
      costs.output += (record.output_tokens * price.output) / 1_000_000
    }
  }
  return {
    totals,
    costs,
    totalCost: costs.cacheHitInput + costs.cacheMissInput + costs.output,
    priced: priceTable !== undefined,
    tier: tiers.size > 1 ? 'mixed' : latestTier,
    latestTier,
  }
}

export type ReplyPerformanceStats = {
  /** 本轮所有已完成模型请求的耗时之和；计时缺失时为 null。 */
  modelDurationMs: number | null
  /** 工具调用耗时之和；没有工具调用为 0，计时缺失时为 null。 */
  toolDurationMs: number | null
  /** 各次请求从发出到首 token 的平均毫秒数。 */
  averageTtftMs: number | null
  /** 输出 tokens / 首 token 到结束的总时长（秒）。 */
  outputTokensPerSecond: number | null
}

const isCompletedTiming = (request: NonNullable<AssistantMessage['requestTimings']>[number]) =>
  request.finishedAt !== undefined && request.finishedAt >= request.startedAt

const messageToolDuration = (message: AssistantMessage): number | null => {
  const calls = message.blocks.filter(
    (block): block is Extract<AssistantMessage['blocks'][number], { type: 'server_tool_use' }> =>
      block.type === 'server_tool_use'
  )
  if (calls.length === 0) {
    return 0
  }
  let total = 0
  for (const call of calls) {
    const timing = message.toolTimings?.find((item) => item.id === call.id)
    if (
      !timing ||
      timing.finishedAt === undefined ||
      timing.finishedAt < timing.startedAt
    ) {
      return null
    }
    total += timing.finishedAt - timing.startedAt
  }
  return total
}

/** 单条助手回复的耗时与速度；旧消息缺少计时字段时返回 null 而不是估算值。 */
export const getReplyPerformanceStats = (message: AssistantMessage): ReplyPerformanceStats => {
  const records = messageUsageRecords(message)
  const requests = message.requestTimings ?? []
  const timingComplete =
    records.length > 0 && requests.length === records.length && requests.every(isCompletedTiming)

  let modelDurationMs: number | null = null
  let totalTtft = 0
  let ttftCount = 0
  let totalOutputTokens = 0
  let totalDecodeMs = 0
  let rateComplete = records.length > 0 && requests.length >= records.length
  for (const request of requests) {
    const ttft =
      request.firstTokenAt !== undefined && request.firstTokenAt >= request.startedAt
        ? request.firstTokenAt - request.startedAt
        : undefined
    if (ttft !== undefined) {
      totalTtft += ttft
      ttftCount += 1
    } else if ((request.outputTokens ?? 0) > 0) {
      rateComplete = false
    }
    if ((request.outputTokens ?? 0) > 0) {
      if (
        request.firstTokenAt === undefined ||
        request.finishedAt === undefined ||
        request.finishedAt <= request.firstTokenAt
      ) {
        rateComplete = false
      } else {
        totalOutputTokens += request.outputTokens ?? 0
        totalDecodeMs += request.finishedAt - request.firstTokenAt
      }
    }
  }

  if (timingComplete) {
    modelDurationMs = requests.reduce(
      (total, request) => total + (request.finishedAt! - request.startedAt),
      0
    )
  }
  return {
    modelDurationMs,
    toolDurationMs: messageToolDuration(message),
    averageTtftMs:
      timingComplete && ttftCount === requests.filter((request) => (request.outputTokens ?? 0) > 0).length
        ? totalTtft / ttftCount
        : null,
    outputTokensPerSecond:
      timingComplete && rateComplete && totalOutputTokens > 0 && totalDecodeMs > 0
        ? (totalOutputTokens * 1000) / totalDecodeMs
        : null,
  }
}

export type ConversationStats = {
  /** 当前分支的用户消息数 */
  rounds: number
  /** 模型请求次数 + 服务端工具调用次数 */
  steps: number
  modelDurationMs: number | null
  toolDurationMs: number | null
  averageTtftMs: number | null
  outputTokensPerSecond: number | null
}

/** 当前分支整个会话的统计；只使用真实保存的计时，不把缺失的数据当成 0。 */
export const getConversationStats = (messages: Message[]): ConversationStats => {
  const assistants = messages.filter(
    (message): message is AssistantMessage => message.role === 'assistant'
  )
  let rounds = 0
  let steps = 0
  let toolCalls = 0
  let hasRequests = false
  let modelComplete = true
  let modelDurationMs = 0
  let toolsComplete = true
  let toolDurationMs = 0
  let hasToolCalls = false
  let totalTtft = 0
  let ttftCount = 0
  let ttftComplete = true
  let totalOutputTokens = 0
  let totalDecodeMs = 0
  let rateComplete = true

  for (const message of messages) {
    if (message.role === 'user') {
      rounds += 1
    }
  }
  for (const message of assistants) {
    const records = messageUsageRecords(message)
    const requests = message.requestTimings ?? []
    steps += records.length
    toolCalls += message.blocks.filter((block) => block.type === 'server_tool_use').length
    if (records.length > 0) {
      hasRequests = true
      const timingComplete =
        requests.length === records.length && requests.every(isCompletedTiming)
      if (!timingComplete) {
        modelComplete = false
        ttftComplete = false
        rateComplete = false
      } else {
        for (const request of requests) {
          modelDurationMs += request.finishedAt! - request.startedAt
          const output = request.outputTokens ?? 0
          if (output > 0) {
            if (
              request.firstTokenAt === undefined ||
              request.finishedAt === undefined ||
              request.finishedAt <= request.firstTokenAt
            ) {
              ttftComplete = false
              rateComplete = false
              continue
            }
            totalTtft += request.firstTokenAt - request.startedAt
            ttftCount += 1
            totalOutputTokens += output
            totalDecodeMs += request.finishedAt - request.firstTokenAt
          }
        }
      }
    }
    const toolDuration = messageToolDuration(message)
    const hasCalls = message.blocks.some((block) => block.type === 'server_tool_use')
    if (hasCalls) {
      hasToolCalls = true
    }
    if (toolDuration === null) {
      toolsComplete = false
    } else if (hasCalls) {
      toolDurationMs += toolDuration
    }
  }
  steps += toolCalls
  return {
    rounds,
    steps,
    modelDurationMs: hasRequests && modelComplete ? modelDurationMs : null,
    toolDurationMs: hasToolCalls && toolsComplete ? toolDurationMs : hasToolCalls ? null : 0,
    averageTtftMs: hasRequests && ttftComplete && ttftCount > 0 && ttftCount === totalOutputRequests(assistants) ? totalTtft / ttftCount : null,
    outputTokensPerSecond:
      hasRequests && rateComplete && totalOutputTokens > 0 && totalDecodeMs > 0
        ? (totalOutputTokens * 1000) / totalDecodeMs
        : null,
  }
}

const totalOutputRequests = (messages: AssistantMessage[]) =>
  messages.reduce(
    (total, message) =>
      total + (message.requestTimings ?? []).filter((request) => (request.outputTokens ?? 0) > 0).length,
    0
  )

export type UsageRangeDays = 7 | 30 | 90

export type UsageChartBucket = UsageTotals & {
  key: string
  startDate: string
  endDate: string
  startTimestamp: number
  endTimestamp: number
}

/**
 * 把每日用量排成固定数量的柱：近 7/30 天每天一根，近 90 天每 3 天汇总为一根。
 * 日期桶始终对齐到本地自然日，最后一根以 anchor 当天结束。
 */
export const buildUsageChartBuckets = (
  days: UsageDay[],
  rangeDays: UsageRangeDays,
  anchor = new Date()
): UsageChartBucket[] => {
  const count = rangeDays === 90 ? 30 : rangeDays
  const span = rangeDays === 90 ? 3 : 1
  const byDate = new Map(days.map((day) => [day.date, day]))
  const endOfToday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate())
  const buckets: UsageChartBucket[] = []
  for (let index = 0; index < count; index += 1) {
    const end = new Date(
      endOfToday.getFullYear(),
      endOfToday.getMonth(),
      endOfToday.getDate() - (count - 1 - index) * span
    )
    const start = new Date(
      end.getFullYear(),
      end.getMonth(),
      end.getDate() - (span - 1)
    )
    const bucket: UsageChartBucket = {
      ...emptyUsageTotals(),
      key: `${localDateKey(start.getTime())}:${localDateKey(end.getTime())}`,
      startDate: localDateKey(start.getTime()),
      endDate: localDateKey(end.getTime()),
      startTimestamp: start.getTime(),
      endTimestamp: end.getTime(),
    }
    for (let offset = 0; offset < span; offset += 1) {
      const date = localDateKey(
        new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset).getTime()
      )
      const day = byDate.get(date)
      if (!day) {
        continue
      }
      bucket.cacheHitInput += day.cacheHitInput
      bucket.cacheMissInput += day.cacheMissInput
      bucket.output += day.output
      bucket.requests += day.requests
    }
    buckets.push(bucket)
  }
  return buckets
}
