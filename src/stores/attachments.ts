import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { resolvePinia } from '@/stores/pinia'
import { getAbortReason, throwIfAborted } from '@/utils/abort'
import { isUploadImageOversized } from '@/utils/resizeUploadImage'
import { uploadFile } from '@/services/api'
import { isRetryableApiError } from '@/services/api'
import {
  describeUploadError,
  describeUploadQuota,
  getUploadPurpose,
  notifyUploadNotice,
  type UploadTask,
} from '@/services/attachments'
import { loadFile } from '@/services/storage'
import type { FileAttachment } from '@/services/chat'

/** 同时上传的文件数 */
const MAX_CONCURRENT = 3

/**
 * 上传任务 slice：tasks 始终整对象替换，值本身保持普通对象（避免 Blob/File 被深度代理）。
 * 上传队列、pending、AbortController 属于 action 编排状态，不是响应式 state。
 */
export const useUploadsStore = defineStore('uploads', () => {
  const tasks = shallowRef<Record<string, UploadTask>>({})
  const queue: (() => Promise<void>)[] = []
  const pending = new Map<string, { promise: Promise<string>; controller: AbortController }>()
  let running = 0

  const next = () => {
    while (running < MAX_CONCURRENT) {
      const job = queue.shift()
      if (!job) {
        return
      }
      running++
      void job().finally(() => {
        running--
        next()
      })
    }
  }

  /** 排队上传，最多同时上传 MAX_CONCURRENT 个；排队期间中止的任务不会发出请求 */
  const enqueueUpload = (
    apiKey: string,
    file: Blob,
    name: string,
    isImage: boolean,
    signal: AbortSignal
  ) =>
    new Promise<string>((resolve, reject) => {
      queue.push(async () => {
        if (signal.aborted) {
          reject(getAbortReason(signal))
          return
        }
        try {
          const body = file instanceof File ? file : new File([file], name, { type: file.type })
          resolve((await uploadFile(apiKey, body, getUploadPurpose(name, isImage), signal)).id)
        } catch (error) {
          reject(error)
        }
      })
      next()
    })

  const setTask = (id: string, task: UploadTask | null) => {
    tasks.value = task
      ? { ...tasks.value, [id]: task }
      : Object.fromEntries(Object.entries(tasks.value).filter(([key]) => key !== id))
  }

  /** 开始（或复用进行中的）上传，返回服务端 file_id；失败时任务记为 error 并抛出原错误 */
  const uploadAttachment = (
    apiKey: string,
    id: string,
    blob: Blob,
    name: string,
    isImage: boolean
  ): Promise<string> => {
    const current = pending.get(id)
    if (current) {
      return current.promise
    }
    const controller = new AbortController()
    setTask(id, { status: 'uploading' })
    const promise = enqueueUpload(apiKey, blob, name, isImage, controller.signal)
      .then((serverId) => {
        setTask(id, { status: 'done', serverId })
        return serverId
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          setTask(id, null)
        } else {
          setTask(id, {
            status: 'error',
            error: describeUploadError(error),
            retryable: isRetryableApiError(error),
          })
          const notice = describeUploadQuota(error)
          if (notice) {
            notifyUploadNotice(notice)
          }
        }
        throw error
      })
      .finally(() => pending.delete(id))
    pending.set(id, { promise, controller })
    return promise
  }

  const cancelUpload = (id: string) => {
    pending.get(id)?.controller.abort()
    setTask(id, null)
  }

  /** 检查旧图片的 file_id。超限返回 null 以触发补传，无法读取原件时保留原 ID。 */
  const checkImageFileIds = async (files: FileAttachment[], signal: AbortSignal) => {
    const checked = new Map<string, string | null>()
    for (const file of files) {
      if (!file.isImage || !file.serverId || file.imageSizeChecked || checked.has(file.id)) {
        continue
      }
      throwIfAborted(signal)
      const oversized = await loadFile(file.id)
        .then((blob) => blob && isUploadImageOversized(blob))
        .catch(() => undefined)
      if (oversized === undefined) {
        continue
      }
      throwIfAborted(signal)
      const task = tasks.value[file.id]
      if (oversized && task?.status === 'done' && task.serverId === file.serverId) {
        cancelUpload(file.id)
      }
      checked.set(file.id, oversized ? null : file.serverId)
    }
    return checked
  }

  return { tasks, setTask, uploadAttachment, cancelUpload, checkImageFileIds }
})

const uploadsStore = () => useUploadsStore(resolvePinia())

export const uploadAttachment = (
  apiKey: string,
  id: string,
  blob: Blob,
  name: string,
  isImage: boolean
) => uploadsStore().uploadAttachment(apiKey, id, blob, name, isImage)

export const cancelUpload = (id: string) => uploadsStore().cancelUpload(id)

export const checkImageFileIds = (files: FileAttachment[], signal: AbortSignal) =>
  uploadsStore().checkImageFileIds(files, signal)
