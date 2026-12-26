<script setup lang="ts">
import clsx from 'clsx'
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useTranslate } from '@/i18n'
import { IconToastError16 } from '@/components/base/icons'
import { useToastStore } from '@/stores/toast'
import styles from './Toast.module.css'

defineOptions({ inheritAttrs: false })

const t = useTranslate()
const { id, message } = storeToRefs(useToastStore())

const text = computed(() => {
  const current = message.value
  return current && typeof current === 'string' ? current : null
})
const rich = computed(() => {
  const current = message.value
  return current && typeof current !== 'string' ? current : null
})
const error = computed(() => rich.value?.type === 'error')
</script>

<template>
  <div
    v-if="text !== null"
    :key="id"
    :class="styles.toast"
    role="status"
  >{{ text }}</div>
  <div
    v-else-if="rich"
    :key="id"
    :class="clsx(styles.toast, error && styles.error)"
    role="status"
  >
    <span
      v-if="error"
      :class="styles.icon"
    ><IconToastError16 /></span>
    <span :class="styles.content">{{ t(rich.key, rich.params) }}<a
      v-if="rich.link"
      :class="styles.link"
      :href="rich.link.href"
      target="_blank"
      rel="noreferrer"
    >{{ t(rich.link.key) }}</a></span>
  </div>
</template>
