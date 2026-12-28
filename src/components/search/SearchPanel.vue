<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import { IconCloseOutline16 } from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import { useSearchPanelStore } from '@/stores/searchPanel'
import { useBackHandler } from '@/composables/useBackHandler'
import SourceCard from './SourceCard.vue'
import styles from './SearchPanel.module.css'

const t = useTranslate()
const searchPanelStore = useSearchPanelStore()
const { entry, sources } = storeToRefs(searchPanelStore)
useBackHandler(() => {
  if (!entry.value) {
    return false
  }
  searchPanelStore.closeSearchPanel()
  return true
}, 700)
</script>

<template>
  <aside v-if="entry" :class="styles.panel">
    <div :class="styles.header">
      <div role="heading" :class="styles.title">{{ t('searchResult') }}</div>
      <IconButton :icon="IconCloseOutline16" :aria-label="t('close')" @click="searchPanelStore.closeSearchPanel()" />
    </div>
    <div :class="styles.content">
      <SourceCard
        v-for="source in sources"
        :key="source.url"
        :source="source"
        :class="styles.item"
      />
    </div>
  </aside>
</template>
