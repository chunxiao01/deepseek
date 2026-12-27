<script setup lang="ts">
import { computed, ref } from 'vue'
import clsx from 'clsx'
import Button from '@/components/base/Button.vue'
import { IconLoadingOutline16, IconUploadOutline14 } from '@/components/base/icons'
import type { HistoryImport } from '@/composables/useHistoryImport'
import { directorySource, zipSource } from '@/services/chat'
import type { ImportSource } from '@/services/chat'
import { useTranslate } from '@/i18n'
import SettingCell from './SettingCell.vue'
import styles from './Settings.module.css'

/** 导入 = 合并：把选中的归档会话加入本地列表，保留已有会话与附件。 */
const props = defineProps<{
  historyImport: HistoryImport
  disabled: boolean
}>()

const t = useTranslate()
const inputRef = ref<HTMLInputElement | null>(null)
const folderRef = ref<HTMLInputElement | null>(null)
const { progress, busy, status, select } = props.historyImport
// Android WebView（含 Capacitor 原生环境）不支持 <input webkitdirectory> 选目录。
const capacitor = (
  window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }
).Capacitor
const showFolderImport =
  !/\bAndroid\b/i.test(navigator.userAgent) && capacitor?.isNativePlatform?.() !== true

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
          v-if="showFolderImport"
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
        v-if="showFolderImport"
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
