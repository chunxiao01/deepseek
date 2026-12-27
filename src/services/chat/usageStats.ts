import * as db from '@/services/storage/chatDb'
import type {
  AssistantMessage,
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
