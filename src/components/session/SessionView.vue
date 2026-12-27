<script setup lang="ts">
import clsx from 'clsx'
import { computed } from 'vue'
import { useIsMobile } from '@/composables/useViewport'
import { useTranslate } from '@/i18n'
import { formatSessionShareText, type Session } from '@/services/chat'
import ChatInput from '@/components/chat/ChatInput.vue'
import MessageList from '@/components/messages/MessageList.vue'
import ShareButton from '@/components/messages/ShareButton.vue'
import MobileHeader from './MobileHeader.vue'
import styles from './SessionView.module.css'

const props = defineProps<{
  session: Session
  streaming: boolean
  siderCollapsed: boolean
}>()

const t = useTranslate()
const isMobile = useIsMobile()
const title = computed(() => props.session.title || t('untitledChat'))
const shareText = computed(() => formatSessionShareText(props.session))
</script>

<template>
  <div :class="styles.view">
    <MobileHeader v-if="isMobile" :title="title" :share-text="shareText" />
    <div v-else :class="styles.header">
      <div :class="clsx(styles.title, siderCollapsed && styles.withCollapsedSider)">
        {{ title }}
      </div>
      <div :class="styles.headerActions">
        <ShareButton
          v-if="shareText"
          :text="shareText"
          :tooltip="t('share')"
          size="m"
          tone="primary"
        />
      </div>
    </div>
    <MessageList :session="session" :streaming="streaming">
      <template #footer>
        <div :class="styles.inputContainer">
          <ChatInput :session-id="session.id" />
          <div :class="styles.caveat">{{ t('contentCaveat') }}</div>
        </div>
      </template>
    </MessageList>
  </div>
</template>
