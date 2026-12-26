<script lang="ts">
export type { MessageVersions } from '@/services/chat'
export type SelectMessageVersion = (messageId: string, anchorTop: number) => void
</script>

<script setup lang="ts">
import { ref } from 'vue'
import { useTranslate } from '@/i18n'
import type { MessageVersions } from '@/services/chat'
import { IconChevronRightOutline14 } from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import styles from './BranchSwitcher.module.css'

const props = defineProps<{
  versions: MessageVersions
  disabled: boolean
  onSelect: (messageId: string, anchorTop: number) => void
}>()

const t = useTranslate()
const anchorRef = ref<HTMLDivElement | null>(null)
const select = (messageId: string) => {
  if (anchorRef.value) {
    props.onSelect(messageId, anchorRef.value.getBoundingClientRect().top)
  }
}
</script>

<template>
  <div
    v-if="props.versions.ids.length > 1"
    ref="anchorRef"
    :class="styles.switcher"
    :aria-label="t('messageVersions')"
    :data-message-version="props.versions.ids[props.versions.index]"
  >
    <IconButton
      :icon="IconChevronRightOutline14"
      :class="styles.previous"
      :aria-label="t('previousVersion')"
      :disabled="props.disabled || props.versions.index <= 0"
      @click="select(props.versions.ids[props.versions.index - 1]!)"
    />
    <span :class="styles.count">
      {{ props.versions.index + 1 }} / {{ props.versions.ids.length }}
    </span>
    <IconButton
      :icon="IconChevronRightOutline14"
      :aria-label="t('nextVersion')"
      :disabled="props.disabled || props.versions.index >= props.versions.ids.length - 1"
      @click="select(props.versions.ids[props.versions.index + 1]!)"
    />
  </div>
</template>
