import { ApiError } from '@/services/api/client'
import { isRetryableApiError } from '@/services/api/errors'
import type { TranslationMessage } from '@/i18n'
import { buildSystemPrompt, serverTools } from './prompt.js'
import { getVisibleMessages } from './branches.js'
import {
  buildCompactionMessages,
  getActiveCompaction,
  planCompaction,
  requestCompaction,
  type CompactPlan,
} from './compact.js'
import { getContextRounds } from './reply.js'
import { estimateContextUsage, estimateSummaryUsage } from './tokens.js'
import type { ChatRequest, Message } from './types.js'
import {
  MODEL,
  get,
  getSession,
  isSessionBusy,
  omitKey,
  persist,
  runtime,
  set,
  settingsStore,
  updateSession,
} from './chatRuntime.js'

type CompactionResult =
  | { status: 'done'; summary: string; afterTokens: number }
  | { status: 'aborted' }
  | { status: 'error'; error: unknown }

/**
 * 执行一次压缩：调用模型生成摘要，成功后写入会话记录。
 * 手动压缩失败时保留错误供界面重试；自动压缩的失败交给回复气泡展示。
 */
const runCompaction = async ({
  sessionId,
  plan,
  history,
  previousSummary,
  previousUpToId,
  beforeTokens,
  keptRounds,
  controller,
  automatic,
}: {
  sessionId: string
  plan: CompactPlan
  history: Message[]
  previousSummary?: string
  previousUpToId?: string
  beforeTokens: number
  /** 本次压缩后实际保留原样的轮数，仅作记录 */
  keptRounds: number
  controller: AbortController
  automatic: boolean
}): Promise<CompactionResult> => {
  set((state) => ({
    compacting: {
      ...state.compacting,
      [sessionId]: { controller, upToId: plan.upToId, rounds: plan.rounds },
    },
    compactErrors: omitKey(state.compactErrors, sessionId),
  }))
  try {
    const settings = settingsStore()
    const summary = await requestCompaction({
      apiKey: settings.apiKey ?? '',
      model: settings.model || MODEL,
      // 与正式请求一致的 system、消息与工具声明，命中 provider 的前缀缓存。
      system: buildSystemPrompt(previousSummary, getSession(sessionId)?.partner),
      messages: buildCompactionMessages(history, { upToId: plan.upToId, previousUpToId }),
      tools: serverTools(plan.summarizable.at(-1)?.[1].search ?? false),
      safetyCheck: settings.safetyCheck,
      signal: controller.signal,
    })
    if (controller.signal.aborted) {
      return { status: 'aborted' }
    }
    const afterTokens = estimateSummaryUsage(summary, plan.kept)
    // 摘要没有让上下文变小就没有意义，按压缩失败处理，避免越压越大。
    if (afterTokens >= beforeTokens) {
      throw new ApiError('protocol', { key: 'compactNotSmaller' })
    }
    updateSession(sessionId, (session) => ({
      ...session,
      compaction: {
        summary,
        createdAt: Date.now(),
        upToId: plan.upToId,
        keepRounds: keptRounds,
        rounds: plan.rounds,
        beforeTokens,
        afterTokens,
      },
      updatedAt: Date.now(),
    }))
    persist(sessionId)
    return { status: 'done', summary, afterTokens }
  } catch (error) {
    if (controller.signal.aborted) {
      return { status: 'aborted' }
    }
    if (!automatic) {
      const message = error instanceof Error ? error.message : String(error)
      const localMessage: TranslationMessage = message
        ? { key: 'compactFailedWithReason', params: { message } }
        : { key: 'compactFailed' }
      set((state) => ({
        compactErrors: {
          ...state.compactErrors,
          [sessionId]: {
            message,
            localMessage,
            retryable: isRetryableApiError(error),
            upToId: plan.upToId,
            rounds: plan.rounds,
          },
        },
      }))
    }
    return { status: 'error', error }
  } finally {
    set((state) => ({ compacting: omitKey(state.compacting, sessionId) }))
  }
}

/** 发送前检查阈值；达到阈值且还有可压缩轮次时先压缩，再继续原请求。 */
export const autoCompactIfNeeded = async (
  sessionId: string,
  request: ChatRequest,
  controller: AbortController,
): Promise<CompactionResult | null> => {
  const settings = settingsStore()
  if (!settings.autoCompact) {
    return null
  }
  const active = getActiveCompaction(getSession(sessionId)?.compaction, request.history)
  const usage = estimateContextUsage(request.history, request.question, active, request.prefix)
  if (usage.tokens < settings.compactThreshold) {
    return null
  }
  const plan = planCompaction(
    getContextRounds(request.history),
    { retainTokens: settingsStore().compactRetainTokens() },
    active?.upToId,
  )
  if (!plan) {
    return null
  }
  const before = estimateContextUsage(request.history, undefined, active, request.prefix)
  return runCompaction({
    sessionId,
    plan,
    history: request.history,
    // 只有旧摘要的边界仍落在本次压缩范围内时才合并，避免把要原样保留的轮次重复写进摘要。
    previousSummary:
      active && plan.summarizable.some(([, reply]) => reply.id === active.upToId)
        ? active.summary
        : undefined,
    previousUpToId: active?.upToId,
    beforeTokens: before.tokens,
    keptRounds: plan.kept.length,
    controller,
    automatic: true,
  })
}

/**
 * 服务端确认上下文超限后的兜底：绕过阈值与保留轮数，压缩尽可能多的轮次。
 * 成功后由调用方重发原请求；失败则保留原报错，不做静默截断。
 */
export const compactAfterOverflow = async (
  sessionId: string,
  controller: AbortController,
): Promise<boolean> => {
  const session = getSession(sessionId)
  if (!session || get().importingHistory || !settingsStore().apiKey) {
    return false
  }
  const path = getVisibleMessages(session)
  const active = getActiveCompaction(session.compaction, path)
  const plan = planCompaction(
    getContextRounds(path),
    { retainTokens: 0, minRounds: 0 },
    active?.upToId,
  )
  if (!plan) {
    return false
  }
  const before = estimateContextUsage(path, undefined, active)
  const result = await runCompaction({
    sessionId,
    plan,
    history: path,
    previousSummary:
      active && plan.summarizable.some(([, reply]) => reply.id === active.upToId)
        ? active.summary
        : undefined,
    previousUpToId: active?.upToId,
    beforeTokens: before.tokens,
    keptRounds: plan.kept.length,
    controller,
    automatic: true,
  })
  return result.status === 'done'
}

export type CompactSessionResult = 'started' | 'empty' | 'busy' | 'unavailable'

/** /compact：手动压缩当前分支；不追加消息，也不触发回复。 */
export const compactSession = (sessionId: string): CompactSessionResult => {
  if (get().importingHistory || runtime.deletingSessions.has(sessionId)) {
    return 'unavailable'
  }
  const session = getSession(sessionId)
  if (!session || !settingsStore().apiKey) {
    return 'unavailable'
  }
  if (isSessionBusy(sessionId)) {
    return 'busy'
  }
  const path = getVisibleMessages(session)
  const active = getActiveCompaction(session.compaction, path)
  const plan = planCompaction(
    getContextRounds(path),
    { retainTokens: settingsStore().compactRetainTokens() },
    active?.upToId,
  )
  if (!plan) {
    return 'empty'
  }
  const before = estimateContextUsage(path, undefined, active)
  void runCompaction({
    sessionId,
    plan,
    history: path,
    previousSummary:
      active && plan.summarizable.some(([, reply]) => reply.id === active.upToId)
        ? active.summary
        : undefined,
    previousUpToId: active?.upToId,
    beforeTokens: before.tokens,
    keptRounds: plan.kept.length,
    controller: new AbortController(),
    automatic: false,
  })
  return 'started'
}
