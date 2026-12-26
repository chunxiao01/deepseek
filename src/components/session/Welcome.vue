<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useIsMobile } from '@/composables/useViewport'
import { useTranslate } from '@/i18n'
import ChatInput from '@/components/chat/ChatInput.vue'
import { usePartnersStore } from '@/stores/partners'
import MobileHeader from './MobileHeader.vue'
import styles from './Welcome.module.css'

const t = useTranslate()
const isMobile = useIsMobile()
// 选中搭档时用它的开场白开局；否则保持默认问候语
const { partners, activeId } = storeToRefs(usePartnersStore())
const partner = computed(() => partners.value.find((item) => item.id === activeId.value))
const greeting = computed(
  () => partner.value?.greeting.trim() || t('welcomeMessageChat250808')
)
</script>

<template>
  <div :class="styles.container">
    <MobileHeader v-if="isMobile" />
    <div :class="styles.welcome">
      <div :class="styles.greeting">{{ greeting }}</div>
      <ChatInput :session-id="null" />
      <div v-if="isMobile" :class="styles.caveat">{{ t('contentCaveat') }}</div>
    </div>
  </div>
</template>
