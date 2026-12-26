import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { CompactError, CompactTask, Session, SessionSummary } from '@/services/chat'

export type ChatState = {
  ready: boolean
  initError: boolean
  /** 历史导入或全部删除期间锁定交互，提交成功前仍展示原有记录。 */
  importingHistory: boolean
  /** 仅列表元数据，按 updatedAt 降序；流式消息更新不会改变此数组。 */
  sessions: SessionSummary[]
  sessionCache: Record<string, Session>
  sessionLoadErrors: Record<string, boolean>
  sessionSaveErrors: Record<string, boolean>
  /** null 表示新对话（欢迎页） */
  activeId: string | null
  /** 正在生成回复的会话 */
  streaming: Record<string, AbortController>
  /** 正在压缩上下文的会话 */
  compacting: Record<string, CompactTask>
  /** 手动压缩失败，等待用户重试；自动压缩的失败显示在回复气泡里。 */
  compactErrors: Record<string, CompactError>
}

/**
 * 会话状态 slice。大对象与 Map/Record 使用 shallowRef 保持普通对象（可写入
 * IndexedDB，不被 Vue 深度代理），每次更新整字段替换，保持原 Zustand 语义。
 * 具体业务 action 位于 services/chat/actions.ts，通过 store.$patch 顶层替换状态。
 */
export const useChatStore = defineStore('chat', () => {
  const ready = ref(false)
  const initError = ref(false)
  const importingHistory = ref(false)
  const sessions = shallowRef<SessionSummary[]>([])
  const sessionCache = shallowRef<Record<string, Session>>({})
  const sessionLoadErrors = shallowRef<Record<string, boolean>>({})
  const sessionSaveErrors = shallowRef<Record<string, boolean>>({})
  const activeId = ref<string | null>(null)
  const streaming = shallowRef<Record<string, AbortController>>({})
  const compacting = shallowRef<Record<string, CompactTask>>({})
  const compactErrors = shallowRef<Record<string, CompactError>>({})

  return {
    ready,
    initError,
    importingHistory,
    sessions,
    sessionCache,
    sessionLoadErrors,
    sessionSaveErrors,
    activeId,
    streaming,
    compacting,
    compactErrors,
  }
})
