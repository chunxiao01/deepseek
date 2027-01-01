import { computed, ref } from 'vue'
import { importHistory, inspectHistory } from '@/services/chat'
import type { ArchiveInspection, ImportSource } from '@/services/chat'
import { errorStatus, type Status } from '@/utils/settingStatus'
import type { TranslationKey } from '@/i18n'
import type { ImportHistoryResult } from '@/services/chat'

/** 选文件后只读目录与索引出勾选列表；确认后按选中会话合并导入，任何错误都提示导入失败。 */
export const useHistoryImport = () => {
  const file = ref<ImportSource | null>(null)
  const inspection = ref<ArchiveInspection | null>(null)
  const selected = ref<ReadonlySet<string>>(new Set())
  const restoreProfile = ref(false)
  const inspecting = ref(false)
  const progress = ref<{ processed: number; total?: number } | null>(null)
  const status = ref<Status>(null)
  let importing = false

  const reset = () => {
    inspection.value = null
    selected.value = new Set()
    restoreProfile.value = false
  }

  /** 只解压 manifest 与索引列出会话，默认全选；失败时清掉文件并提示原因。 */
  const select = async (next: ImportSource) => {
    if (inspecting.value || importing) {
      return
    }
    status.value = null
    reset()
    file.value = next
    inspecting.value = true
    try {
      const archive = await inspectHistory(next)
      inspection.value = archive
      selected.value = new Set(archive.sessions.map((session) => session.id))
      restoreProfile.value = archive.profile !== null && !archive.profileInvalid
    } catch (error) {
      file.value = null
      status.value = errorStatus('historyImportFailed', error)
    } finally {
      inspecting.value = false
    }
  }

  const toggle = (id: string, checked: boolean) => {
    const next = new Set(selected.value)
    if (checked) {
      next.add(id)
    } else {
      next.delete(id)
    }
    selected.value = next
  }

  /** 全选只作用于当前可见（可能已过滤）的会话。 */
  const toggleAll = (ids: string[], checked: boolean) => {
    const next = new Set(selected.value)
    for (const id of ids) {
      if (checked) {
        next.add(id)
      } else {
        next.delete(id)
      }
    }
    selected.value = next
  }

  const cancel = () => {
    reset()
    file.value = null
  }

  const confirm = async () => {
    if (!file.value || importing || selected.value.size === 0) {
      return
    }
    importing = true
    const source = file.value
    const sessionIds = selected.value
    const shouldRestoreProfile =
      restoreProfile.value && inspection.value?.profile !== null && !inspection.value?.profileInvalid
    reset()
    progress.value = { processed: 0 }
    status.value = null
    try {
      const { imported, skipped, profileStatus } = await importHistory(source, {
        sessionIds,
        restoreProfile: shouldRestoreProfile,
        onProgress: (processed, total) => {
          progress.value = { processed, total }
        },
      })
      file.value = null
      if (imported === 0 && skipped > 0) {
        status.value = { key: 'historyImportAllSkipped', params: { skipped } }
      } else if (skipped > 0) {
        status.value = {
          key: 'historyImportedWithSkipped',
          params: { count: imported, skipped },
        }
      } else {
        status.value = {
          key: imported === 1 ? 'historyImportedOne' : 'historyImported',
          params: { count: imported },
        }
      }
      if (status.value && profileStatus !== 'none') {
        const suffix: Record<
          Exclude<ImportHistoryResult['profileStatus'], 'none'>,
          { key: TranslationKey; error?: boolean }
        > = {
          restored: { key: 'historyProfileRestored' },
          restoredWithoutAvatar: { key: 'historyProfileAvatarDropped', error: true },
          invalid: { key: 'historyProfileInvalidSuffix', error: true },
          storageFailed: { key: 'historyProfileSaveFailed', error: true },
        }
        status.value = { ...status.value, suffix: suffix[profileStatus] }
      }
    } catch (error) {
      file.value = null
      status.value = errorStatus('historyImportFailed', error)
    } finally {
      importing = false
      progress.value = null
    }
  }

  const busy = computed(() => progress.value !== null || inspecting.value)

  return {
    file,
    inspection,
    selected,
    restoreProfile,
    inspecting,
    busy,
    progress,
    status,
    select: (next: ImportSource) => {
      void select(next)
    },
    cancel,
    toggle,
    toggleAll,
    dismiss: () => {
      reset()
      file.value = null
      status.value = null
    },
    confirm,
  }
}

export type HistoryImport = ReturnType<typeof useHistoryImport>
