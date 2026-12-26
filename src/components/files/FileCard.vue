<script setup lang="ts">
import clsx from 'clsx'
import { computed } from 'vue'
import { useTranslate } from '@/i18n'
import { formatSize, getExtension } from '@/services/attachments'
import type { FileViewLink } from '@/composables/useFileView'
import { IconCloseFill14, IconRefreshOutline16 } from '@/components/base/icons'
import FileIcon from './FileIcon.vue'
import styles from './FileCard.module.css'

/**
 * 文档文件卡片：图标 + 文件名 + 「扩展名 大小」或状态文案。
 * 输入框内失败时描边和说明标红；可重试时显示刷新图标，不可重试时常显红色删除按钮。
 * 消息里的不可重试文件保留普通边框和状态说明。
 */
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  name: string
  size: number
  status?: 'uploading' | 'done' | 'error'
  error?: string
  onRetry?: () => void
  onRemove?: () => void
  link?: FileViewLink
}>()

const t = useTranslate()
const ext = computed(() => getExtension(props.name))
const status = computed(() => props.status ?? 'done')

const description = computed(() => {
  if (status.value === 'uploading') {
    return t('uploadFileStatusUploading')
  }
  if (status.value === 'error') {
    return props.error ?? t('uploadFileStatusFailed')
  }
  // 不可重试（过大、格式不支持）时保留文件图标并显示原因
  return [ext.value, formatSize(props.size)].filter(Boolean).join(' ')
})

const retryAction = computed(() => (status.value === 'error' ? props.onRetry : undefined))
const fileLink = computed(() => (status.value === 'done' ? props.link : undefined))
const title = computed(() =>
  status.value === 'error'
    ? props.onRetry
      ? t('uploadRetry', { message: description.value })
      : description.value
    : props.name
)

const onCardClick = () => {
  retryAction.value?.()
}

const onRemoveClick = () => {
  props.onRemove?.()
}
</script>

<template>
  <div
    :class="
      clsx(
        styles.card,
        props.onRemove && styles.editable,
        status === 'error' && (props.onRemove || props.onRetry) && styles.failed,
        (retryAction || fileLink) && styles.clickable
      )
    "
    :title="title"
    @click="onCardClick"
  >
    <div :class="clsx(styles.icon, status === 'error' && props.onRetry && styles.retry)">
      <span v-if="status === 'uploading'" :class="styles.spinner" />
      <IconRefreshOutline16 v-else-if="status === 'error' && props.onRetry" />
      <FileIcon v-else :ext="ext" />
    </div>
    <div :class="styles.content">
      <div :class="styles.caption">{{ props.name }}</div>
      <div :class="styles.subCaption">{{ description }}</div>
    </div>
    <a v-if="fileLink" v-bind="fileLink" :aria-label="props.name" />
    <button
      v-if="props.onRemove"
      type="button"
      :class="clsx(styles.remove, status === 'error' && !props.onRetry && styles.invalidRemove)"
      :aria-label="t('delete')"
      @click.stop="onRemoveClick"
    >
      <IconCloseFill14 />
    </button>
  </div>
</template>
