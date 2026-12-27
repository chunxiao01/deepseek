import { resolvePinia } from '@/stores/pinia'
import { useSettingsStore } from '@/stores/settings'
import { useChatStore, type ChatState } from '@/stores/chat'
import { useUploadsStore } from '@/stores/attachments'
import { usePartnersStore } from '@/stores/partners'
import { useDraftsStore } from '@/stores/drafts'
import * as db from '@/services/storage/chatDb'
import type { ChatModel } from '@/services/api/types'
import {
  isPinned,
  toSessionSummary,
  type AssistantMessage,
  type Session,
  type SessionSummary,
} from './types.js'

/** deepseek-flash 同时支持深度思考与图片输入 */
export const MODEL: ChatModel = 'deepseek-flash'
/** 服务端判定 file_id 失效后，重新补传并重发的最多次数（不含首次请求） */
export const FILE_RETRY_LIMIT = 2
/** 退避基数，第 n 次重试等待 2^n 倍；连续失败达到上限就放弃，把原始报错展示出来 */
export const FILE_RETRY_BASE_DELAY = 1000
/** 保留最近打开的详情；当前会话、生成中及尚未成功保存的会话不淘汰。 */
export const SESSION_CACHE_LIMIT = 5

/**
 * 跨模块共享的可变运行时状态：模块各自持有的是同一份引用，
 * 会话生命周期中的清理（例如替换历史）也会作用于这里。
 */
export const runtime = {
  /** 允许自动补标题的请求；手动重命名后取消本轮标题写入，包含主动清空标题的情况。 */
  titleRequests: new Set<AbortController>(),
  sessionAccess: new Map<string, number>(),
  unsavedSessions: new Set<string>(),
  /** 保存失败时保留原件，重试成功后才释放。 */
  pendingFiles: new Map<string, db.StoredFile[]>(),
  deletingSessions: new Set<string>(),
  deletionTasks: new Set<Promise<boolean>>(),
  streamFlushes: new Map<string, () => void>(),
  accessSequence: 0,
  historyEpoch: 0,
  initTask: undefined as Promise<void> | undefined,
  sessionLoads: new Map<string, { promise: Promise<void> }>(),
}

export const chatStore = () => useChatStore(resolvePinia())
export const uploadsStore = () => useUploadsStore(resolvePinia())
export const settingsStore = () => useSettingsStore(resolvePinia())
export const draftsStore = () => useDraftsStore(resolvePinia())
export const partnersStore = () => usePartnersStore(resolvePinia())

/** Pinia store 的当前状态快照视图（只读读取；更新一律走 set/$patch）。 */
export const get = (): ChatState => chatStore() as unknown as ChatState

export type ChatStateUpdate = Partial<ChatState> | ((state: ChatState) => Partial<ChatState>)

/**
 * 对应原 Zustand 的顶层浅合并：对象/数组/Record 整体替换，不做递归 merge。
 * 用 Pinia 的函数式 $patch 一次提交，保持 Vue 的批处理与订阅语义。
 */
export const set = (partial: ChatStateUpdate) => {
  const store = chatStore()
  const next = typeof partial === 'function' ? partial(get()) : partial
  store.$patch((state) => {
    Object.assign(state, next)
  })
}

export const sortSessions = (sessions: SessionSummary[]) =>
  [...sessions].sort((a, b) => {
    if (isPinned(a) !== isPinned(b)) {
      return isPinned(a) ? -1 : 1
    }
    if (isPinned(a) && isPinned(b)) {
      return (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0)
    }
    return b.updatedAt - a.updatedAt
  })

export const getSession = (id: string) => {
  const cache = get().sessionCache
  return Object.hasOwn(cache, id) ? cache[id] : undefined
}

export const getStreamController = (id: string) => {
  const streams = get().streaming
  return Object.hasOwn(streams, id) ? streams[id] : undefined
}

export const getCompactTask = (id: string) => {
  const tasks = get().compacting
  return Object.hasOwn(tasks, id) ? tasks[id] : undefined
}

/** 生成或压缩期间锁定会话的写操作。 */
export const isSessionBusy = (id: string) => Boolean(getStreamController(id) ?? getCompactTask(id))

export const omitKey = <T>(record: Record<string, T>, key: string): Record<string, T> => {
  if (!Object.hasOwn(record, key)) {
    return record
  }
  return Object.fromEntries(Object.entries(record).filter(([id]) => id !== key))
}

export const sameSummary = (a: SessionSummary, b: SessionSummary) =>
  a.title === b.title &&
  a.createdAt === b.createdAt &&
  a.updatedAt === b.updatedAt &&
  a.pinnedAt === b.pinnedAt

export const touchSession = (id: string) => runtime.sessionAccess.set(id, ++runtime.accessSequence)

export const trimSessionCache = () => {
  const state = get()
  const ids = Object.keys(state.sessionCache)
  if (ids.length <= SESSION_CACHE_LIMIT) {
    return
  }
  const removable = ids
    .filter(
      (id) =>
        id !== state.activeId &&
        !Object.hasOwn(state.streaming, id) &&
        !Object.hasOwn(state.compacting, id) &&
        !runtime.unsavedSessions.has(id) &&
        !runtime.deletingSessions.has(id),
    )
    .sort((a, b) => (runtime.sessionAccess.get(a) ?? 0) - (runtime.sessionAccess.get(b) ?? 0))
  const evicted = new Set(removable.slice(0, ids.length - SESSION_CACHE_LIMIT))
  for (const id of evicted) {
    runtime.sessionAccess.delete(id)
  }
  if (evicted.size > 0) {
    set({
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([id]) => !evicted.has(id)),
      ),
    })
  }
}

export const updateSession = (id: string, update: (session: Session) => Session) =>
  set((state) => {
    const previous = Object.hasOwn(state.sessionCache, id) ? state.sessionCache[id] : undefined
    if (!previous) {
      return state
    }
    const session = update(previous)
    if (session === previous) {
      return state
    }
    return {
      sessionCache: { ...state.sessionCache, [id]: session },
      sessions: sameSummary(previous, session)
        ? state.sessions
        : sortSessions(
            state.sessions.map((summary) =>
              summary.id === id ? toSessionSummary(session) : summary,
            ),
          ),
    }
  })

export const updateReply = (sessionId: string, reply: AssistantMessage) =>
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.id === reply.id
        ? { ...reply, parentId: message.parentId, selectedChildId: message.selectedChildId }
        : message,
    ),
  }))

export const persist = (sessionId: string) => {
  const session = getSession(sessionId)
  if (session) {
    runtime.unsavedSessions.add(sessionId)
    if (runtime.deletingSessions.has(sessionId)) {
      return
    }
    const epoch = runtime.historyEpoch
    const files = runtime.pendingFiles.get(sessionId)
    void db
      .saveSession(session, files)
      .then(() => {
        if (epoch !== runtime.historyEpoch || !getSession(sessionId)) {
          return
        }
        if (runtime.pendingFiles.get(sessionId) === files) {
          runtime.pendingFiles.delete(sessionId)
        }
        if (getSession(sessionId) === session) {
          runtime.unsavedSessions.delete(sessionId)
          set((state) => ({
            sessionSaveErrors: Object.fromEntries(
              Object.entries(state.sessionSaveErrors).filter(([id]) => id !== sessionId),
            ),
          }))
          trimSessionCache()
        }
      })
      .catch((error: unknown) => {
        db.reportStorageError('save session')(error)
        if (epoch === runtime.historyEpoch && getSession(sessionId)) {
          set((state) => ({
            sessionSaveErrors: { ...state.sessionSaveErrors, [sessionId]: true },
          }))
        }
      })
  }
}

/** 等所有回复的收尾（落盘）完成 */
export const waitForIdle = (sessionId?: string) =>
  new Promise<void>((resolve) => {
    const isIdle = (state: ChatState) =>
      sessionId === undefined
        ? Object.keys(state.streaming).length === 0 && Object.keys(state.compacting).length === 0
        : !Object.hasOwn(state.streaming, sessionId) && !Object.hasOwn(state.compacting, sessionId)
    if (isIdle(get())) {
      resolve()
      return
    }
    const unsubscribe = chatStore().$subscribe(
      (_mutation, state) => {
        if (!isIdle(state as ChatState)) {
          return
        }
        unsubscribe()
        resolve()
      },
      { detached: true, flush: 'sync' },
    )
  })
