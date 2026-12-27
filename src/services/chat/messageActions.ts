import { createId } from '@/utils/id'
import { prepareDraftMessage } from '@/stores/drafts'
import { appendBranch, getVisibleMessages, selectVersion } from './branches.js'
import { canContinueReply } from './reply.js'
import {
  toSessionSummary,
  type AssistantMessage,
  type MessageFeedback,
  type Session,
  type UserMessage,
} from './types.js'
import {
  MODEL,
  draftsStore,
  get,
  getCompactTask,
  getSession,
  getStreamController,
  isSessionBusy,
  partnersStore,
  persist,
  runtime,
  set,
  settingsStore,
  touchSession,
  trimSessionCache,
  updateReply,
  updateSession,
  uploadsStore,
} from './chatRuntime.js'
import { streamReply } from './streaming.js'

export const stopReply = (sessionId: string) => getStreamController(sessionId)?.abort()

export const stopCompact = (sessionId: string) => getCompactTask(sessionId)?.controller.abort()

/** 按当前开关创建回复：深度思考对应 thinking，智能搜索控制 deepseek_web_search。 */
const createReply = (): AssistantMessage => {
  const { thinking, search, model, reasoningEffort } = settingsStore()
  return {
    id: createId(),
    role: 'assistant',
    createdAt: Date.now(),
    model: model || MODEL,
    thinking,
    ...(reasoningEffort ? { reasoningEffort } : {}),
    search,
    prefix: true,
    status: 'pending',
    blocks: [],
  }
}

/**
 * 提交指定会话的最新草稿；null 表示新建会话。
 * 同步接收成功才清空草稿，附件原件由会话接管；保存失败仍通过保存入口重试。
 */
export const sendMessage = (targetSessionId: string | null) => {
  if (get().importingHistory || !get().ready) {
    return false
  }
  const prepared = prepareDraftMessage(
    draftsStore().getDraft(targetSessionId),
    uploadsStore().tasks,
  )
  if (!prepared) {
    return false
  }
  const { text, files } = prepared
  const now = Date.now()
  let sessionId = targetSessionId
  if (
    sessionId !== null &&
    (runtime.deletingSessions.has(sessionId) || isSessionBusy(sessionId) || !getSession(sessionId))
  ) {
    return false
  }
  if (sessionId === null) {
    const partner = partnersStore().activePartner()
    const session: Session = {
      id: createId(),
      title: '',
      createdAt: now,
      updatedAt: now,
      messages: [],
      rootMessageId: null,
      // 快照搭档：之后编辑搭档不会改写这轮对话的行为
      ...(partner ? { partner: { ...partner } } : {}),
    }
    sessionId = session.id
    touchSession(session.id)
    set((state) => ({
      sessions: [toSessionSummary(session), ...state.sessions],
      sessionCache: { ...state.sessionCache, [session.id]: session },
      activeId: session.id,
    }))
  }
  const current = getSession(sessionId)
  if (!current) {
    return false
  }
  const history = getVisibleMessages(current)
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: text,
    files: files.map(({ id, serverId, name, size, isImage, mimeType }) => ({
      id,
      serverId,
      // 草稿附件已上传成功，每张图片都在上传前检查过长边，超限的已缩小。
      imageSizeChecked: isImage,
      name,
      size,
      isImage,
      mimeType,
    })),
    createdAt: now,
  }
  const reply = createReply()
  updateSession(sessionId, (session) => ({
    ...appendBranch(session, history.at(-1)?.id ?? null, [question, reply]),
    updatedAt: now,
  }))
  if (files.length > 0) {
    runtime.pendingFiles.set(sessionId, [
      ...(runtime.pendingFiles.get(sessionId) ?? []),
      ...files.map(({ id, blob }) => ({ id, blob })),
    ])
  }
  persist(sessionId)
  draftsStore().clearSentDraft(targetSessionId)
  void streamReply(sessionId, reply, { history, question })
  return true
}

/** 重新生成当前路径上的回答：在原问题下新增版本，不覆盖旧回答和后续对话。 */
export const regenerateReply = (sessionId: string, messageId?: string) => {
  if (get().importingHistory || runtime.deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || isSessionBusy(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const index =
    messageId === undefined ? path.length - 1 : path.findIndex((m) => m.id === messageId)
  const question = path[index - 1]
  if (question?.role !== 'user' || path[index]?.role !== 'assistant') {
    return
  }
  const history = path.slice(0, index - 1)
  const reply = createReply()
  updateSession(sessionId, (s) => ({
    ...appendBranch(s, question.id, [reply]),
    updatedAt: Date.now(),
  }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history, question })
}

/** 编辑提问后新增同父版本，保留原文件；旧问题的所有回答与后续对话仍可切回。 */
export const editMessage = (sessionId: string, messageId: string, content: string): boolean => {
  if (get().importingHistory || runtime.deletingSessions.has(sessionId)) {
    return false
  }
  const session = getSession(sessionId)
  if (!session || isSessionBusy(sessionId)) {
    return false
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((message) => message.id === messageId)
  const previous = path[index]
  const text = content.trim()
  if (previous?.role !== 'user' || (!text && previous.files.length === 0)) {
    return false
  }
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: text,
    files: previous.files,
    createdAt: Date.now(),
  }
  const reply = createReply()
  updateSession(sessionId, (s) => ({
    ...appendBranch(s, path[index - 1]?.id ?? null, [question, reply]),
    updatedAt: Date.now(),
  }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, index), question })
  return true
}

export const selectMessageVersion = (sessionId: string, messageId: string) => {
  if (get().importingHistory || runtime.deletingSessions.has(sessionId)) {
    return
  }
  if (isSessionBusy(sessionId)) {
    return
  }
  updateSession(sessionId, (session) => selectVersion(session, messageId))
  persist(sessionId)
}

/** 点赞/点踩只保存在本机消息上；再次点击同项取消，点另一项则切换。 */
export const setMessageFeedback = (
  sessionId: string,
  messageId: string,
  feedback: MessageFeedback | null
) => {
  if (get().importingHistory || runtime.deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || isSessionBusy(sessionId)) {
    return
  }
  let changed = false
  updateSession(sessionId, (current) => ({
    ...current,
    messages: current.messages.map((message) => {
      if (
        message.id !== messageId ||
        message.role !== 'assistant' ||
        (message.feedback ?? null) === feedback
      ) {
        return message
      }
      changed = true
      if (feedback) {
        return { ...message, feedback }
      }
      const next = { ...message }
      delete next.feedback
      return next
    }),
  }))
  if (changed) {
    persist(sessionId)
  }
}

/** 已结束并保留内容的轮次才可分支；生成中、出错或忙时不可用。 */
export const canBranchReply = (message: AssistantMessage) =>
  message.status === 'done' || message.status === 'stopped'

const usageRecordCount = (message: AssistantMessage) =>
  message.usageHistory?.length ?? (message.usage ? 1 : 0)

/**
 * 在新对话中分支：把当前可见分支截至这条助手回复的历史复制到新会话并切换过去。
 * 原会话完全不变；新会话里的历史用量只用于展示，不重复计入本地 Token 统计。
 */
export const branchConversation = (sessionId: string, messageId: string): string | null => {
  if (get().importingHistory || runtime.deletingSessions.has(sessionId)) {
    return null
  }
  if (isSessionBusy(sessionId)) {
    return null
  }
  const source = getSession(sessionId)
  if (!source) {
    return null
  }
  const visible = getVisibleMessages(source)
  const index = visible.findIndex((message) => message.id === messageId)
  const target = visible[index]
  if (!target || target.role !== 'assistant' || !canBranchReply(target)) {
    return null
  }
  const messages = structuredClone(visible.slice(0, index + 1))
  for (const message of messages) {
    if (message.role !== 'assistant') {
      continue
    }
    const inherited = usageRecordCount(message)
    if (inherited > 0) {
      message.usageInheritedCount = inherited
    }
  }
  const now = Date.now()
  const session: Session = {
    id: createId(),
    title: source.title,
    createdAt: now,
    updatedAt: now,
    messages,
    rootMessageId: messages[0]?.id ?? null,
    ...(source.partner ? { partner: structuredClone(source.partner) } : {}),
    ...(source.compaction && messages.some((message) => message.id === source.compaction!.upToId)
      ? { compaction: structuredClone(source.compaction) }
      : {}),
  }
  touchSession(session.id)
  set((state) => ({
    sessions: [toSessionSummary(session), ...state.sessions],
    sessionCache: { ...state.sessionCache, [session.id]: session },
    activeId: session.id,
  }))
  persist(session.id)
  trimSessionCache()
  return session.id
}

/** 继续最后一条未完成的回答：保留原消息与开关，仅将新流的内容追加到原块之后。 */
export const continueReply = (sessionId: string, messageId: string) => {
  if (get().importingHistory || runtime.deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || isSessionBusy(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const question = path.at(-2)
  const previous = path.at(-1)
  if (
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.id !== messageId ||
    !canContinueReply(previous)
  ) {
    return
  }
  const { thinking, search, model, reasoningEffort } = settingsStore()
  const reply: AssistantMessage = {
    ...previous,
    // 未记录请求配置的回复，续写时使用默认模型和当前开关。
    model: previous.model ?? model ?? MODEL,
    thinking: previous.thinking ?? thinking,
    reasoningEffort: previous.reasoningEffort ?? reasoningEffort ?? undefined,
    search: previous.search ?? search,
    status: 'pending',
    stopReason: undefined,
    stopDetails: undefined,
    error: undefined,
  }
  updateReply(sessionId, reply)
  updateSession(sessionId, (s) => ({ ...s, updatedAt: Date.now() }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, -2), question, prefix: previous })
}

/** 附件补传失败后重试：保留原回答位置，重新补传并请求 */
export const retryUpload = (sessionId: string, messageId: string) => {
  if (get().importingHistory || runtime.deletingSessions.has(sessionId)) {
    return
  }
  const session = getSession(sessionId)
  if (!session || isSessionBusy(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((message) => message.id === messageId)
  const question = path[index - 1]
  const previous = path[index]
  if (
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.error?.kind !== 'upload'
  ) {
    return
  }
  const reply: AssistantMessage = { ...previous, status: 'pending', error: undefined }
  updateReply(sessionId, reply)
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, index - 1), question })
}
