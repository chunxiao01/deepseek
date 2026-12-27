import * as db from '@/services/storage/chatDb'
import { normalizeSession } from './branches.js'
import { settleReply } from './reply.js'
import type { Session, SessionSummary } from './types.js'
import {
  draftsStore,
  get,
  getCompactTask,
  getSession,
  getStreamController,
  omitKey,
  persist,
  runtime,
  sameSummary,
  set,
  sortSessions,
  touchSession,
  trimSessionCache,
  updateSession,
  waitForIdle,
} from './chatRuntime.js'

export const retrySaveSessions = () => {
  if (!get().importingHistory) {
    runtime.unsavedSessions.forEach(persist)
  }
}

/** 离开前先合并尚未绘制的增量；隐藏期间浏览器可能暂停动画帧。 */
export const bindChatPersistence = () => {
  const save = () => {
    if (get().importingHistory) {
      return
    }
    for (const [id, flush] of runtime.streamFlushes) {
      flush()
      persist(id)
    }
    for (const id of runtime.unsavedSessions) {
      if (!runtime.streamFlushes.has(id)) {
        persist(id)
      }
    }
  }
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      save()
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', save)
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', save)
  }
}

/** 仍在生成中的回复（页面关闭或导出时未结束）按「已停止」处理 */
const settleInterrupted = (session: Session): Session => {
  if (
    !session.messages.some(
      (m) => m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming'),
    )
  ) {
    return session
  }
  return {
    ...session,
    messages: session.messages.map((m) =>
      m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
        ? settleReply(m, 'stopped', session.updatedAt)
        : m,
    ),
  }
}

export const initChat = (): Promise<void> => {
  if (get().ready) {
    return Promise.resolve()
  }
  if (runtime.initTask) {
    return runtime.initTask
  }
  const epoch = runtime.historyEpoch
  set({ initError: false })
  const task = (async () => {
    try {
      const summaries = await db.loadSessionSummaries()
      if (epoch === runtime.historyEpoch) {
        set({ ready: true, sessions: sortSessions(summaries) })
      }
    } catch (error) {
      if (epoch === runtime.historyEpoch) {
        set({ initError: true })
        db.reportStorageError('read local sessions')(error)
      }
    } finally {
      if (epoch === runtime.historyEpoch) {
        runtime.initTask = undefined
      }
    }
  })()
  runtime.initTask = task
  return task
}

/** 同一会话合并并发读取；切换只改变 activeId，旧请求不会把界面切回去。 */
export const ensureSessionLoaded = (id: string): Promise<void> => {
  if (getSession(id)) {
    return Promise.resolve()
  }
  const pending = runtime.sessionLoads.get(id)
  if (pending) {
    return pending.promise
  }
  const epoch = runtime.historyEpoch
  set((state) => ({ sessionLoadErrors: { ...state.sessionLoadErrors, [id]: false } }))
  const load = { promise: Promise.resolve() }
  runtime.sessionLoads.set(id, load)
  load.promise = (async () => {
    try {
      const stored = await db.loadSession(id)
      if (epoch !== runtime.historyEpoch || runtime.sessionLoads.get(id) !== load) {
        return
      }
      const summary = get().sessions.find((session) => session.id === id)
      if (!summary) {
        return
      }
      if (!stored) {
        throw new Error(`Session ${id} is missing from local storage`)
      }
      const settled = settleInterrupted(normalizeSession(stored))
      // 读取期间可能已在列表重命名，保留最新元数据，不能让旧读取覆盖它。
      const session = sameSummary(settled, summary) ? settled : { ...settled, ...summary }
      touchSession(id)
      set((state) => ({ sessionCache: { ...state.sessionCache, [id]: session } }))
      if (session !== stored) {
        persist(id)
      }
      trimSessionCache()
    } catch (error) {
      if (epoch === runtime.historyEpoch && runtime.sessionLoads.get(id) === load) {
        set((state) => ({ sessionLoadErrors: { ...state.sessionLoadErrors, [id]: true } }))
        db.reportStorageError('read session')(error)
      }
    } finally {
      if (runtime.sessionLoads.get(id) === load) {
        runtime.sessionLoads.delete(id)
      }
    }
  })()
  return load.promise
}

/**
 * 替换历史对话：先写入暂存，成功后原子替换旧记录；写入为空即删除全部会话与附件。
 * 期间停止生成并禁止修改会话；失败时清除暂存，保留原有记录。
 */
export const replaceHistory = async (write: () => Promise<void>): Promise<number> => {
  if (get().importingHistory) {
    throw new Error('History replacement is already in progress')
  }
  set({ importingHistory: true })
  try {
    for (const controller of Object.values(get().streaming)) {
      controller.abort()
    }
    for (const task of Object.values(get().compacting)) {
      task.controller.abort()
    }
    // 已开始的单条删除先同步到内存，避免本次替换失败后列表残留已被删除的记录。
    await Promise.all(runtime.deletionTasks)
    runtime.historyEpoch += 1
    runtime.initTask = undefined
    runtime.sessionLoads.clear()
    await waitForIdle()
    await db.clearStaging()
    let summaries: SessionSummary[]
    try {
      await write()
      summaries = await db.commitStaging()
    } catch (error) {
      await db.clearStaging().catch(db.reportStorageError('clear unfinished history replacement'))
      throw error
    }
    runtime.sessionAccess.clear()
    runtime.unsavedSessions.clear()
    runtime.pendingFiles.clear()
    draftsStore().clearAllDrafts()
    set({
      ready: true,
      initError: false,
      sessions: sortSessions(summaries),
      sessionCache: {},
      sessionLoadErrors: {},
      sessionSaveErrors: {},
      activeId: null,
      compacting: {},
      compactErrors: {},
    })
    return summaries.length
  } finally {
    set({ importingHistory: false })
    retrySaveSessions()
    const { activeId, ready } = get()
    // 替换失败时恢复被取消的详情读取，原有记录继续可用。
    if (activeId !== null) {
      void ensureSessionLoaded(activeId)
    } else if (!ready) {
      void initChat()
    }
  }
}

/**
 * 把导入内容合并进现有历史对话：不清空已有会话、附件、草稿或当前会话。
 * 与 replaceHistory 一样先写入暂存，校验与写入全部成功后在一个事务里合并；
 * 中途失败时清除暂存，正式数据保持导入前的状态。
 */
export const mergeHistory = async (
  write: () => Promise<void>
): Promise<{ summaries: SessionSummary[]; added: number; skipped: number }> => {
  if (get().importingHistory) {
    throw new Error('History import is already in progress')
  }
  set({ importingHistory: true })
  try {
    for (const controller of Object.values(get().streaming)) {
      controller.abort()
    }
    for (const task of Object.values(get().compacting)) {
      task.controller.abort()
    }
    await Promise.all(runtime.deletionTasks)
    runtime.historyEpoch += 1
    runtime.initTask = undefined
    runtime.sessionLoads.clear()
    await waitForIdle()
    await db.clearStaging()
    let result: Awaited<ReturnType<typeof db.mergeStaging>>
    try {
      await write()
      result = await db.mergeStaging()
    } catch (error) {
      await db.clearStaging().catch(db.reportStorageError('clear unfinished history merge'))
      throw error
    }
    runtime.sessionAccess.clear()
    runtime.unsavedSessions.clear()
    runtime.pendingFiles.clear()
    set({
      ready: true,
      initError: false,
      sessions: sortSessions(result.summaries),
      sessionCache: {},
      sessionLoadErrors: {},
      sessionSaveErrors: {},
      compacting: {},
      compactErrors: {},
    })
    return result
  } finally {
    set({ importingHistory: false })
    retrySaveSessions()
    const { activeId, ready } = get()
    // 合并失败时原有详情仍在；成功时刚清空了缓存，这里恢复当前打开的会话。
    if (activeId !== null) {
      void ensureSessionLoaded(activeId)
    } else if (!ready) {
      void initChat()
    }
  }
}

export const newChat = () => {
  if (!get().importingHistory) {
    set({ activeId: null })
    trimSessionCache()
  }
}

export const selectSession = (id: string) => {
  if (!get().importingHistory && get().sessions.some((session) => session.id === id)) {
    touchSession(id)
    set({ activeId: id })
    void ensureSessionLoaded(id)
    trimSessionCache()
  }
}

export const renameSession = (id: string, title: string) => {
  if (get().importingHistory || runtime.deletingSessions.has(id)) {
    return
  }
  const controller = getStreamController(id)
  if (controller) {
    runtime.titleRequests.delete(controller)
  }
  if (getSession(id)) {
    updateSession(id, (session) => ({ ...session, title }))
    persist(id)
  } else {
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === id ? { ...session, title } : session,
      ),
    }))
    void db.renameSession(id, title).catch(db.reportStorageError('rename session'))
  }
}

/**
 * 置顶/取消置顶。置顶不刷新 updatedAt，只记录置顶时间，取消后仍留在原来的时间分组。
 * 未打开的会话只改摘要列表并写入数据库，下次打开详情时自然带上同一字段。
 */
export const setSessionPinned = (id: string, pinned: boolean) => {
  if (get().importingHistory || runtime.deletingSessions.has(id)) {
    return
  }
  const pinnedAt = pinned ? Date.now() : undefined
  if (getSession(id)) {
    updateSession(id, (session) => ({ ...session, pinnedAt }))
    persist(id)
  } else {
    set((state) => ({
      sessions: sortSessions(
        state.sessions.map((session) => (session.id === id ? { ...session, pinnedAt } : session))
      ),
    }))
    void db.setSessionPinned(id, pinnedAt).catch(db.reportStorageError('pin session'))
  }
}

/**
 * 删除会话；本地原件仅在没有其他会话引用时清理。远端文件不删：导入、编辑、重新生成都会复用同一个附件，
 * 同一服务端文件可能被多个会话引用，不维护引用计数。
 */
export const removeSession = (id: string): Promise<boolean> => {
  const task = removeSessionData(id).finally(() => runtime.deletionTasks.delete(task))
  runtime.deletionTasks.add(task)
  return task
}

const removeSessionData = async (id: string): Promise<boolean> => {
  if (get().importingHistory || runtime.deletingSessions.has(id)) {
    return false
  }
  const epoch = runtime.historyEpoch
  runtime.deletingSessions.add(id)
  try {
    getStreamController(id)?.abort()
    getCompactTask(id)?.controller.abort()
    // 等本会话的流收尾，避免删除之后又被收尾保存写回来。
    await waitForIdle(id)
    if (epoch !== runtime.historyEpoch) {
      return false
    }
    await db.deleteSession(id)
    if (epoch !== runtime.historyEpoch) {
      return true
    }
    runtime.sessionLoads.delete(id)
    runtime.sessionAccess.delete(id)
    runtime.unsavedSessions.delete(id)
    runtime.pendingFiles.delete(id)
    draftsStore().clearDraft(id)
    set((state) => ({
      sessions: state.sessions.filter((session) => session.id !== id),
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([key]) => key !== id),
      ),
      sessionLoadErrors: Object.fromEntries(
        Object.entries(state.sessionLoadErrors).filter(([key]) => key !== id),
      ),
      sessionSaveErrors: Object.fromEntries(
        Object.entries(state.sessionSaveErrors).filter(([key]) => key !== id),
      ),
      compacting: omitKey(state.compacting, id),
      compactErrors: omitKey(state.compactErrors, id),
      activeId: state.activeId === id ? null : state.activeId,
    }))
    return true
  } catch (error) {
    db.reportStorageError('delete session')(error)
    return false
  } finally {
    runtime.deletingSessions.delete(id)
    // 删除失败时保留会话，并保存停止生成后的最新状态。
    if (getSession(id)) {
      if (get().importingHistory) {
        runtime.unsavedSessions.add(id)
      } else {
        persist(id)
      }
    }
  }
}
