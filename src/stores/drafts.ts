import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { resolvePinia } from '@/stores/pinia'
import { cancelUpload, uploadAttachment } from '@/stores/attachments'
import type { TranslationMessage } from '@/i18n'
import { createId } from '@/utils/id'
import { isImage, resolveMimeType, validateFiles, type UploadTask } from '@/services/attachments'
import type { FileAttachment } from '@/services/chat'

export type DraftAttachment = {
  /** 本地标识，也是 IndexedDB 原件与上传任务的 key */
  id: string
  file: File
  isImage: boolean
}

type Draft = { text: string; attachments: DraftAttachment[] }

export const EMPTY_DRAFT: Draft = { text: '', attachments: [] }

const upload = (attachment: DraftAttachment, apiKey: string) => {
  // 上传任务负责记录错误，输入框的附件卡片展示失败及重试入口。
  void uploadAttachment(
    apiKey,
    attachment.id,
    attachment.file,
    attachment.file.name,
    attachment.isImage
  ).catch(() => {})
}

/** 草稿只保存在本次页面的内存中，独立于会话详情缓存；null 是新对话的草稿。 */
export const useDraftsStore = defineStore('drafts', () => {
  /** Map 每次更新都替换为新的 Map，和原 Zustand 的不可变替换语义一致。 */
  const drafts = shallowRef<Map<string | null, Draft>>(new Map())

  const getDraft = (sessionId: string | null): Draft =>
    drafts.value.get(sessionId) ?? EMPTY_DRAFT

  const updateDraft = (sessionId: string | null, update: (draft: Draft) => Draft) => {
    const draft = update(drafts.value.get(sessionId) ?? EMPTY_DRAFT)
    const next = new Map(drafts.value)
    if (draft.text || draft.attachments.length > 0) {
      next.set(sessionId, draft)
    } else {
      next.delete(sessionId)
    }
    drafts.value = next
  }

  const setDraftText = (sessionId: string | null, text: string) =>
    updateDraft(sessionId, (draft) => ({ ...draft, text }))

  /** 整批校验通过后才加入草稿并开始上传。 */
  const addDraftFiles = (
    sessionId: string | null,
    files: File[],
    apiKey: string
  ): TranslationMessage | null => {
    if (files.length === 0) {
      return null
    }
    const error = validateFiles(files, getDraft(sessionId).attachments.length)
    if (error) {
      return error
    }
    const added = files.map(
      (file): DraftAttachment => ({
        id: createId(),
        file,
        isImage: isImage(resolveMimeType(file)),
      })
    )
    updateDraft(sessionId, (draft) => ({ ...draft, attachments: [...draft.attachments, ...added] }))
    added.forEach((attachment) => upload(attachment, apiKey))
    return null
  }

  const retryDraftAttachment = (
    sessionId: string | null,
    attachmentId: string,
    apiKey: string
  ) => {
    const attachment = getDraft(sessionId).attachments.find((item) => item.id === attachmentId)
    if (attachment) {
      upload(attachment, apiKey)
    }
  }

  const removeDraftAttachment = (sessionId: string | null, attachmentId: string) => {
    const attachment = getDraft(sessionId).attachments.find((item) => item.id === attachmentId)
    if (!attachment) {
      return
    }
    cancelUpload(attachment.id)
    updateDraft(sessionId, (draft) => ({
      ...draft,
      attachments: draft.attachments.filter((item) => item.id !== attachmentId),
    }))
  }

  /** 发送成功后原件与 serverId 已交给会话，保留上传完成态。 */
  const clearSentDraft = (sessionId: string | null) => {
    updateDraft(sessionId, () => EMPTY_DRAFT)
  }

  /** 删除会话或替换历史成功后，释放尚未发送的草稿及上传任务。 */
  const clearDraft = (sessionId: string | null) => {
    getDraft(sessionId).attachments.forEach((attachment) => cancelUpload(attachment.id))
    updateDraft(sessionId, () => EMPTY_DRAFT)
  }

  const clearAllDrafts = () => {
    for (const draft of drafts.value.values()) {
      draft.attachments.forEach((attachment) => cancelUpload(attachment.id))
    }
    drafts.value = new Map()
  }

  return {
    drafts,
    getDraft,
    setDraftText,
    addDraftFiles,
    retryDraftAttachment,
    removeDraftAttachment,
    clearSentDraft,
    clearDraft,
    clearAllDrafts,
  }
})

const draftsStore = () => useDraftsStore(resolvePinia())

export const getDraft = (sessionId: string | null): Draft => draftsStore().getDraft(sessionId)

export const setDraftText = (sessionId: string | null, text: string) =>
  draftsStore().setDraftText(sessionId, text)

export const addDraftFiles = (
  sessionId: string | null,
  files: File[],
  apiKey: string
): TranslationMessage | null => draftsStore().addDraftFiles(sessionId, files, apiKey)

export const retryDraftAttachment = (
  sessionId: string | null,
  attachmentId: string,
  apiKey: string
) => draftsStore().retryDraftAttachment(sessionId, attachmentId, apiKey)

/** 发送按钮和实际提交共用规则：有内容，且全部附件已上传成功。 */
export const prepareDraftMessage = (draft: Draft, tasks: Record<string, UploadTask>) => {
  const text = draft.text.trim()
  if (!text && draft.attachments.length === 0) {
    return null
  }
  const files: (FileAttachment & { serverId: string; blob: Blob })[] = []
  for (const attachment of draft.attachments) {
    const task = tasks[attachment.id]
    if (task?.status !== 'done' || !task.serverId) {
      return null
    }
    files.push({
      id: attachment.id,
      serverId: task.serverId,
      name: attachment.file.name,
      size: attachment.file.size,
      isImage: attachment.isImage,
      mimeType: resolveMimeType(attachment.file),
      blob: attachment.file,
    })
  }
  return { text, files }
}

export const removeDraftAttachment = (sessionId: string | null, attachmentId: string) =>
  draftsStore().removeDraftAttachment(sessionId, attachmentId)

export const clearSentDraft = (sessionId: string | null) => draftsStore().clearSentDraft(sessionId)

export const clearDraft = (sessionId: string | null) => draftsStore().clearDraft(sessionId)

export const clearAllDrafts = () => draftsStore().clearAllDrafts()
