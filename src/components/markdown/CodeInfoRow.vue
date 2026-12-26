<script setup lang="ts">
import { ref } from 'vue'
import { useTranslate } from '@/i18n'
import { IconCheckOutline16, IconCopyOutline16 } from '@/components/base/icons'
import { useToastStore } from '@/stores/toast'
import { copyText } from '@/utils/clipboard'
import styles from './CodeBlock.module.css'

const props = defineProps<{
  code: string
  infostring: string
  showDiagram: boolean
  onToggleDiagram?: () => void
}>()

const t = useTranslate()
const toastStore = useToastStore()
const copied = ref(false)

const copy = async () => {
  if (!(await copyText(props.code))) {
    toastStore.show({ key: 'copyFailed' })
    return
  }
  copied.value = true
  setTimeout(() => {
    copied.value = false
  }, 1500)
}
</script>

<template>
  <div :class="styles.container">
    <div v-if="onToggleDiagram" class="md-code-block-switch" :aria-label="t('mermaidSwitchLabel')">
      <button
        type="button"
        :class="styles.button"
        :aria-pressed="showDiagram"
        @click="!showDiagram && onToggleDiagram?.()"
      >
        {{ t('mermaidDiagram') }}
      </button>
      <button
        type="button"
        :class="styles.button"
        :aria-pressed="!showDiagram"
        @click="showDiagram && onToggleDiagram?.()"
      >
        {{ t('mermaidCode') }}
      </button>
    </div>
    <span v-else :class="styles.name">{{ infostring }}</span>
    <button type="button" :class="styles.button" @click="copy">
      <IconCheckOutline16 v-if="copied" />
      <IconCopyOutline16 v-else />
      <span>{{ t(copied ? 'copied' : 'copy') }}</span>
    </button>
  </div>
</template>
