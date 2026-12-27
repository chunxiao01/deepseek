<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import Button from '@/components/base/Button.vue'
import { IconDownloadOutline16 } from '@/components/base/icons'
import { exportHistory } from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import { useTranslate } from '@/i18n'
import { errorStatus, type Status } from '@/utils/settingStatus'
import { NativeDownloadUnsupportedError, saveBlob } from '@/utils/saveBlob'
import SettingCell from './SettingCell.vue'
import styles from './Settings.module.css'

/** 将全部会话及图片导出为 ZIP 文件并下载 */
const props = defineProps<{ disabled: boolean }>()

const t = useTranslate()
const { sessions } = storeToRefs(useChatStore())
const empty = computed(() => sessions.value.length === 0)
const busy = ref(false)
const status = ref<Status>(null)

const onExport = async () => {
  busy.value = true
  status.value = null
  try {
    const { name, blob } = await exportHistory()
    const result = await saveBlob(blob, name)
    status.value = result.location
      ? { key: 'historyExportSaved', params: { location: result.location } }
      : { key: 'historyExportSuccess' }
  } catch (error) {
    status.value =
      error instanceof NativeDownloadUnsupportedError
        ? { key: 'historyExportNativeUnsupported', error: true }
        : errorStatus('historyExportFailed', error)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <SettingCell
    :label="t('exportAllLabel')"
    :description="t('historyExportDescription')"
    :status="status"
  >
    <template #action>
      <Button
        variant="outlined"
        size="m"
        :class="styles.cellButton"
        :disabled="props.disabled || busy || empty"
        @click="onExport()"
      >
        <IconDownloadOutline16 />
        {{ t('exportAllDownload') }}
      </Button>
    </template>
  </SettingCell>
</template>
