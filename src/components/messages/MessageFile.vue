<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import { useUploadsStore } from '@/stores/attachments'
import type { FileAttachment } from '@/services/chat'
import { IconPhotoErrorFill20, IconRefreshOutline16 } from '@/components/base/icons'
import Tooltip from '@/components/base/Tooltip.vue'
import FileCard from '@/components/files/FileCard.vue'
import { useFileView } from '@/composables/useFileView'
import styles from './MessageFile.module.css'

/**
 * 消息里的附件：
 * - 图片：纯图片显示 120×120 缩略图，与文件混排时为 64×64；上传中显示 loading 蒙层，
 *   上传失败显示品牌色描边 + 中心重试图标（可重试）或 photo-error 图标（不可重试）。
 * - 文件：显示文件卡片。
 */
const props = defineProps<{
  file: FileAttachment
  /** 本条消息补传失败且可重试时提供 */
  onRetry: (() => void) | null
  /** 同一消息中混排了文档时，图片缩略图为 64px 紧凑尺寸 */
  compact?: boolean
}>()

const t = useTranslate()
const { image, url, link } = useFileView(props.file.id, props.file.name)
const failedUrl = ref<string | null>(null)
const { tasks } = storeToRefs(useUploadsStore())
const uploadTask = computed(() => {
  if (props.file.serverId) {
    return null
  }
  const task = tasks.value[props.file.id]
  return task?.status === 'uploading' || task?.status === 'error' ? task : null
})
const uploading = computed(() => uploadTask.value?.status === 'uploading')
const failed = computed(() => uploadTask.value?.status === 'error')
const errorText = computed(() =>
  uploadTask.value?.status === 'error'
    ? t(uploadTask.value.error.key, uploadTask.value.error.params)
    : undefined
)
const retry = computed(() =>
  failed.value && uploadTask.value?.status === 'error' && uploadTask.value.retryable
    ? props.onRetry
    : null
)
const retryLabel = computed(() =>
  t('uploadRetry', { message: errorText.value ?? t('uploadFileStatusFailed') })
)
</script>

<template>
  <template v-if="image && url !== null">
    <!-- 上传中：本地原件已在 IndexedDB，先垫在蒙层下显示，避免只有一块灰色占位 -->
    <div
      v-if="uploading"
      :class="[styles.image, styles.imageThumb, props.compact && styles.compact]"
      :title="props.file.name"
    >
      <template v-if="url">
        <span v-if="failedUrl === url" :class="styles.failedIcon" role="img" :aria-label="props.file.name">
          <IconPhotoErrorFill20 />
        </span>
        <img v-else :src="url" :alt="props.file.name" @error="failedUrl = url ?? null" />
      </template>
      <div :class="styles.overlay"><span :class="styles.spinner" /></div>
    </div>

    <!-- 上传失败不可重试：保留缩略图，底部渐变显示原因 -->
    <div
      v-else-if="failed && !retry"
      :class="[styles.image, styles.imageThumb, props.compact && styles.compact]"
      :title="errorText"
      :aria-label="errorText"
    >
      <template v-if="url">
        <span v-if="failedUrl === url" :class="styles.failedIcon" role="img" :aria-label="props.file.name">
          <IconPhotoErrorFill20 />
        </span>
        <img v-else :src="url" :alt="props.file.name" @error="failedUrl = url ?? null" />
      </template>
      <span v-else :class="styles.failedIcon"><IconPhotoErrorFill20 /></span>
      <span
        v-if="errorText && errorText !== t('uploadFileStatusFailed')"
        :class="styles.reason"
      >{{ errorText }}</span>
    </div>

    <!-- 上传失败可重试：缩略图 + 红色描边 + 蒙层重试图标，原因在底部 -->
    <Tooltip v-else-if="failed && retry" :content="retryLabel">
      <button
        type="button"
        :class="[
          styles.image,
          styles.imageThumb,
          styles.retryImage,
          props.compact && styles.compact,
        ]"
        :aria-label="retryLabel"
        @click="retry ?? undefined"
      >
        <template v-if="url">
          <span v-if="failedUrl === url" :class="styles.failedIcon" role="img" :aria-label="props.file.name">
            <IconPhotoErrorFill20 />
          </span>
          <img v-else :src="url" :alt="props.file.name" @error="failedUrl = url ?? null" />
        </template>
        <div :class="[styles.overlay, styles.retryOverlay]"><IconRefreshOutline16 /></div>
        <span
          v-if="errorText && errorText !== t('uploadFileStatusFailed')"
          :class="styles.reason"
        >{{ errorText }}</span>
      </button>
    </Tooltip>

    <!-- 正常态：链接到原件 -->
    <a
      v-else-if="link"
      :class="[styles.image, styles.imageThumb, props.compact && styles.compact]"
      v-bind="link"
      :title="props.file.name"
    >
      <template v-if="url">
        <span v-if="failedUrl === url" :class="styles.failedIcon" role="img" :aria-label="props.file.name">
          <IconPhotoErrorFill20 />
        </span>
        <img v-else :src="url" :alt="props.file.name" @error="failedUrl = url ?? null" />
      </template>
    </a>

    <!-- 原件还没加载出来（极短暂） -->
    <div v-else :class="styles.image" />
  </template>

  <FileCard
    v-else
    :name="props.file.name"
    :size="props.file.size"
    :status="uploading ? 'uploading' : failed ? 'error' : 'done'"
    :error="errorText"
    :on-retry="retry ?? undefined"
    :link="link"
  />
</template>
