<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import Button from '@/components/base/Button.vue'
import { IconDownloadOutline16 } from '@/components/base/icons'
import { exportHistory } from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import { useTranslate } from '@/i18n'
import { errorStatus, type Status } from '@/utils/settingStatus'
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
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } catch (error) {
    status.value = errorStatus('historyExportFailed', error)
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
