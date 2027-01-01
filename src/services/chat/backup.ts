import { formatDate } from '@/utils/format'
import * as db from '@/services/storage/chatDb'
import type { ArchiveInspection } from '@/services/history/inspectArchive'
import type { ImportSource } from '@/services/history/source'
import type { ImportProgressCallback } from '@/services/history/importArchive'
import { mergeHistory, replaceHistory } from './actions'
import { useChatStore } from '@/stores/chat'
import { resolvePinia } from '@/stores/pinia'
import type { Session } from './types'
import { useIdentityStore } from '@/stores/identity'
import type { IdentityProfile } from '@/services/identity/profile'

export type { ArchiveInspection, ArchiveSessionPreview } from '@/services/history/inspectArchive'
export { BackupError } from '@/services/history/errors'
export type { ImportSource } from '@/services/history/source'
export { directorySource, zipSource } from '@/services/history/source'

// 导入、导出与全部删除串行处理，避免读取归档时数据被清空或两个替换事务交错。
let backupQueue: Promise<unknown> = Promise.resolve()

const enqueueBackup = <T>(run: () => Promise<T>): Promise<T> => {
  const task = backupQueue.then(run)
  backupQueue = task.catch(() => {})
  return task
}

const backupFileName = (date: Date) => `deepseek_data-${formatDate(date)}.zip`

/** 导出为历史会话导出格式的 ZIP，可再次导入。 */
export const exportHistory = (): Promise<{ name: string; blob: Blob }> =>
  enqueueBackup(async () => {
    // 列表和已加载内容保留导出开始时的快照；未打开的会话逐条读取，不填满详情缓存。
    // arch:allow-store-snapshot — 导出期间固定开始时的列表与缓存快照，不用于响应式视图。
    const { sessions, sessionCache } = useChatStore(resolvePinia())
    async function* readSessions(): AsyncGenerator<Session> {
      for (const summary of sessions) {
        const session = Object.hasOwn(sessionCache, summary.id)
          ? sessionCache[summary.id]
          : await db.loadSession(summary.id)
        if (!session) {
          throw new Error(`History session disappeared during export: ${summary.id}`)
        }
        // 详情读取期间可能重命名，归档标题与开始时的列表保持一致。
        yield { ...session, ...summary }
      }
    }
    const { exportArchive } = await import('@/services/history/exportArchive')
    const now = new Date()
    let profile: IdentityProfile | null = null
    try {
      profile = useIdentityStore(resolvePinia()).snapshot()
    } catch {
      // 身份存储异常不应阻断历史导出。
    }
    const blob = await exportArchive(readSessions(), profile)
    return { name: backupFileName(now), blob }
  })

/**
 * 只读取目录、manifest 与索引，列出归档内的会话供用户勾选。
 * 不解压会话正文与图片，因此体积大的归档也能很快出列表。
 */
export const inspectHistory = (source: ImportSource): Promise<ArchiveInspection> =>
  enqueueBackup(async () => {
    const { inspectArchive } = await import('@/services/history/inspectArchive')
    return inspectArchive(source)
  })

export type ImportHistoryResult = {
  /** 实际新增的会话数，包含同 ID 不同内容而另存一份的导入会话 */
  imported: number
  /** 与本地完全一致而跳过的重复会话数 */
  skipped: number
  /** 可选身份恢复结果；未请求恢复时为 none */
  profileStatus: 'none' | 'restored' | 'restoredWithoutAvatar' | 'invalid' | 'storageFailed'
}

/**
 * 确认合并后调用：先检查 ZIP 格式与版本，校验失败时保留正在生成的回答；
 * 通过后从 ZIP 流式写入暂存，成功后在一个事务里合并进原有会话与图片原件（不清空旧数据）。
 * 传入 sessionIds 时只导入选中的会话；未选中任何会话时不改动本地数据。
 */
export const importHistory = (
  source: ImportSource,
  options: {
    sessionIds?: ReadonlySet<string>
    onProgress?: ImportProgressCallback
    restoreProfile?: boolean
  } = {}
): Promise<ImportHistoryResult> =>
  enqueueBackup(async () => {
    if (options.sessionIds?.size === 0) {
      return { imported: 0, skipped: 0, profileStatus: 'none' }
    }
    const { checkArchiveFormat, importArchive } = await import('@/services/history/importArchive')
    await checkArchiveFormat(source)
    const result = await mergeHistory(() => importArchive(source, options))
    let profileStatus: ImportHistoryResult['profileStatus'] = 'none'
    if (options.restoreProfile) {
      try {
        const { readProfileExtension } = await import('@/services/history/profileArchive')
        const { listSourceEntries } = await import('@/services/history/source')
        const entries = await listSourceEntries(source)
        const extension = await readProfileExtension(source, entries)
        if (extension.invalid) {
          profileStatus = 'invalid'
        } else if (extension.profile) {
          try {
            const { avatarsDropped } = await useIdentityStore(resolvePinia()).restoreProfile(
              extension.profile
            )
            profileStatus = avatarsDropped ? 'restoredWithoutAvatar' : 'restored'
          } catch (error) {
            profileStatus =
              error instanceof Error && error.message === 'Invalid identity profile'
                ? 'invalid'
                : 'storageFailed'
          }
        }
      } catch {
        profileStatus = 'invalid'
      }
    }
    return { imported: result.added, skipped: result.skipped, profileStatus }
  })

/** 确认删除后调用：以空历史原子替换全部本地会话与附件，保留 API Key 和其他设置。 */
export const clearHistory = (): Promise<void> =>
  enqueueBackup(async () => {
    await replaceHistory(async () => {})
  })
