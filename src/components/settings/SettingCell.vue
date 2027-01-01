<script setup lang="ts">
import clsx from 'clsx'
import { computed } from 'vue'
import { useTranslate } from '@/i18n'
import type { Status } from '@/utils/settingStatus'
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

const suffixText = computed(() =>
  props.status?.suffix
    ? t(props.status.suffix.key, props.status.suffix.params)
    : null,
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
      <div
        v-if="suffixText"
        :class="clsx(styles.description, status?.suffix?.error && styles.error)"
      >
        {{ suffixText }}
      </div>
    </div>
    <slot name="action" />
  </div>
</template>
