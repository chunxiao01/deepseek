<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import { IconCloseOutline16 } from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import { closeSearchPanel, useSearchPanelStore } from '@/stores/searchPanel'
import SourceCard from './SourceCard.vue'
import styles from './SearchPanel.module.css'

const t = useTranslate()
const { entry, sources } = storeToRefs(useSearchPanelStore())
</script>

<template>
  <aside v-if="entry" :class="styles.panel">
    <div :class="styles.header">
      <div role="heading" :class="styles.title">{{ t('searchResult') }}</div>
      <IconButton :icon="IconCloseOutline16" :aria-label="t('close')" @click="closeSearchPanel" />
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
