<script lang="ts">
import * as Vue from 'vue'
import { importHistory, inspectHistory } from '@/services/chat'
import type { ArchiveInspection, ImportSource } from '@/services/chat'
import { errorStatus, type Status } from './SettingCell.vue'

/** 选文件后只读目录与索引出勾选列表；确认后按选中会话覆盖导入，任何错误都提示导入失败。 */
export const useHistoryImport = () => {
  const file = Vue.ref<ImportSource | null>(null)
  const inspection = Vue.ref<ArchiveInspection | null>(null)
  const selected = Vue.ref<ReadonlySet<string>>(new Set())
  const inspecting = Vue.ref(false)
  const progress = Vue.ref<{ processed: number; total?: number } | null>(null)
  const status = Vue.ref<Status>(null)
  let importing = false

  const reset = () => {
    inspection.value = null
    selected.value = new Set()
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
    reset()
    progress.value = { processed: 0 }
    status.value = null
    try {
      const count = await importHistory(source, {
        sessionIds,
        onProgress: (processed, total) => {
          progress.value = { processed, total }
        },
      })
      file.value = null
      status.value = { key: count === 1 ? 'historyImportedOne' : 'historyImported', params: { count } }
    } catch (error) {
      file.value = null
      status.value = errorStatus('historyImportFailed', error)
    } finally {
      importing = false
      progress.value = null
    }
  }

  const busy = Vue.computed(() => progress.value !== null || inspecting.value)

  return {
    file,
    inspection,
    selected,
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
</script>

<script setup lang="ts">
import { computed, ref } from 'vue'
import clsx from 'clsx'
import Button from '@/components/base/Button.vue'
import { IconLoadingOutline16, IconUploadOutline14 } from '@/components/base/icons'
import { directorySource, zipSource } from '@/services/chat'
import { useTranslate } from '@/i18n'
import SettingCell from './SettingCell.vue'
import styles from './Settings.module.css'

/** 导入 = 覆盖：用选中文件替换本地全部会话与附件。 */
const props = defineProps<{
  historyImport: HistoryImport
  disabled: boolean
}>()

const t = useTranslate()
const inputRef = ref<HTMLInputElement | null>(null)
const folderRef = ref<HTMLInputElement | null>(null)
const { progress, busy, status, select } = props.historyImport

const progressInfo = computed(() => {
  const active = progress.value
  if (!active || active.total === undefined) {
    return null
  }
  return {
    processed: active.processed,
    total: active.total,
    width: `${active.total ? (active.processed / active.total) * 100 : 0}%`,
  }
})

/** 目录选择：webkitRelativePath 的首段是选中的根目录，剥掉后与归档内路径对齐。 */
const readDirectory = (files: FileList | null): ImportSource | null => {
  const map = new Map<string, File>()
  let root = ''
  for (const file of Array.from(files ?? [])) {
    const relative =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
    const segments = relative.split('/')
    if (segments.length > 1) {
      root ||= segments[0] ?? ''
      map.set(segments.slice(1).join('/'), file)
    } else {
      map.set(relative, file)
    }
  }
  return map.size > 0 ? directorySource(root || 'archive', map) : null
}

const onZipChange = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (file) {
    select(zipSource(file))
  }
}

const onFolderChange = (event: Event) => {
  const target = event.target as HTMLInputElement
  const source = readDirectory(target.files)
  target.value = ''
  if (source) {
    select(source)
  }
}
</script>

<template>
  <SettingCell
    :class="progress ? styles.importing : undefined"
    :label="t('historyImport')"
    :description="t('historyImportDescription')"
    :status="status"
  >
    <template #action>
      <div :class="styles.importActions">
        <Button
          variant="outlined"
          size="m"
          :class="clsx(styles.cellButton, styles.uploadButton)"
          :aria-busy="busy"
          :aria-label="busy ? t('historyImport') : undefined"
          :disabled="disabled"
          @click="inputRef?.click()"
        >
          <IconLoadingOutline16 v-if="busy" />
          <template v-else>
            <IconUploadOutline14 />
            {{ t('upload') }}
          </template>
        </Button>
        <Button
          variant="outlined"
          size="m"
          :class="styles.cellButton"
          :disabled="disabled"
          :title="t('historyImportFolderHint')"
          @click="folderRef?.click()"
        >
          {{ t('historyImportFolder') }}
        </Button>
      </div>
      <input
        ref="inputRef"
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed"
        hidden
        @change="onZipChange"
      />
      <input
        ref="folderRef"
        type="file"
        multiple
        hidden
        webkitdirectory="true"
        directory="true"
        @change="onFolderChange"
      />
      <div v-if="progressInfo" :class="styles.importProgress">
        <div
          :class="styles.importTrack"
          role="progressbar"
          :aria-label="t('historyImport')"
          :aria-valuemin="0"
          :aria-valuemax="progressInfo.total"
          :aria-valuenow="progressInfo.processed"
        >
          <span :style="{ width: progressInfo.width }" />
        </div>
        <span>{{ progressInfo.processed }} / {{ progressInfo.total }}</span>
      </div>
    </template>
  </SettingCell>
</template>
