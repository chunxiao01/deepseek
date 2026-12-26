<script setup lang="ts">
import { IconMenuOutline20, IconNewChatOutline20 } from '@/components/base/icons'
import { useTranslate } from '@/i18n'
import { newChat } from '@/services/chat'
import IconButton from '@/components/base/IconButton.vue'
import { useMobileSiderStore } from '@/stores/mobileSider'
import styles from './MobileHeader.module.css'

defineProps<{ title?: string }>()
const t = useTranslate()
const mobileSiderStore = useMobileSiderStore()
</script>

<template>
  <div :class="styles.header">
    <IconButton
      size="xl"
      tone="primary"
      :icon="IconMenuOutline20"
      :aria-label="t('expandSiderbarButton')"
      @click="mobileSiderStore.openMobileSider()"
    />
    <template v-if="title !== undefined">
      <div :class="styles.title">{{ title }}</div>
      <IconButton
        size="xl"
        tone="primary"
        :icon="IconNewChatOutline20"
        :aria-label="t('newChat')"
        @click="newChat"
      />
    </template>
  </div>
</template>
