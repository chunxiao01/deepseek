<script setup lang="ts">
import clsx from 'clsx'
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import { useFileView } from '@/composables/useFileView'
import { useUploadsStore } from '@/stores/attachments'
import type { UploadTask } from '@/services/attachments'
import type { DraftAttachment } from '@/stores/drafts'
import { IconCloseFill14, IconRefreshOutline16 } from '@/components/base/icons'
import Tooltip from '@/components/base/Tooltip.vue'
import FileCard from '../files/FileCard.vue'
import styles from './ChatInput.module.css'

/** 输入框里的文件：图片显示缩略图，其余显示文件卡片 */
defineOptions({ inheritAttrs: false })

const UPLOADING: UploadTask = { status: 'uploading' }

const props = defineProps<{
  item: DraftAttachment
  onRetry: () => void
  onRemove: () => void
}>()

const t = useTranslate()
const { image, url, link } = useFileView(props.item.file, props.item.file.name)
const { tasks } = storeToRefs(useUploadsStore())
const task = computed(() => tasks.value[props.item.id] ?? UPLOADING)
const status = computed(() => task.value.status)
const error = computed(() => {
  const current = task.value
  return current.status === 'error' ? t(current.error.key, current.error.params) : undefined
})
// 过大、格式不支持等重试无效的失败只提示原因，需删除后再发送
const retry = computed(() => {
  const current = task.value
  return current.status === 'error' && current.retryable ? props.onRetry : undefined
})
const failed = computed(() => status.value === 'error')
const retryLabel = computed(() =>
  t('uploadRetry', { message: error.value ?? t('uploadFileStatusFailed') })
)
// 「上传失败」只显示重试图标，其余原因写在图片上：可重试时在图标下方，不可重试时贴底
const showReason = computed(
  () => failed.value && error.value !== undefined && error.value !== t('uploadFileStatusFailed')
)
</script>

<template>
  <div
    v-if="image && url !== null"
    :class="clsx(styles.attachment, failed && styles.attachmentFailed)"
    :title="error ?? props.item.file.name"
  >
    <a v-if="link && status === 'done'" v-bind="link">
      <img v-if="url" :src="url" :alt="props.item.file.name" />
    </a>
    <img v-else-if="url" :src="url" :alt="props.item.file.name" />
    <div v-if="status === 'uploading'" :class="styles.uploading" />
    <Tooltip v-if="failed && retry" :content="retryLabel">
      <button type="button" :class="styles.failed" :aria-label="retryLabel" @click="retry">
        <IconRefreshOutline16 />
        <span v-if="showReason" :class="styles.failedReason">{{ error }}</span>
      </button>
    </Tooltip>
    <div
      v-if="failed && !retry"
      :class="clsx(styles.failed, styles.failedStatic)"
      :aria-label="error"
    >
      <span v-if="showReason" :class="styles.failedReason">{{ error }}</span>
    </div>
    <button
      type="button"
      :class="clsx(styles.remove, failed && !retry && styles.invalidRemove)"
      :aria-label="t('delete')"
      @click="props.onRemove"
    >
      <IconCloseFill14 />
    </button>
  </div>
  <FileCard
    v-else
    :name="props.item.file.name"
    :size="props.item.file.size"
    :status="status"
    :link="link"
    :error="error"
    :on-retry="retry"
    :on-remove="props.onRemove"
  />
</template>
