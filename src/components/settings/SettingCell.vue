<script lang="ts">
import { BackupError } from '@/services/chat'
import type { TranslationKey, TranslationMessage } from '@/i18n'

/** `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。 */
export type Status = (TranslationMessage & { error?: boolean; reason?: TranslationKey }) | null

/** 导出失败附带原因：预期的错误用对应文案作原因，其他错误用错误信息。 */
export const errorStatus = (key: TranslationKey, error: unknown): Status => ({
  key,
  ...(error instanceof BackupError
    ? { reason: error.key }
    : { params: { message: error instanceof Error ? error.message : String(error) } }),
  error: true,
})
</script>

<script setup lang="ts">
import clsx from 'clsx'
import { computed } from 'vue'
import { useTranslate } from '@/i18n'
import styles from './Settings.module.css'

const props = defineProps<{
  label: string
  description?: string
  status: Status
}>()

const t = useTranslate()

const statusText = computed(() =>
  props.status
    ? t(
        props.status.key,
        props.status.reason ? { message: t(props.status.reason) } : props.status.params,
      )
    : props.description,
)
</script>

<template>
  <div :class="clsx(styles.cell, styles.row)">
    <div :class="styles.text">
      <div :class="styles.label">{{ label }}</div>
      <div
        v-if="status || description"
        :class="clsx(styles.description, status?.error && styles.error)"
      >
        {{ statusText }}
      </div>
    </div>
    <slot name="action" />
  </div>
</template>
