<script setup lang="ts">
import { ref } from 'vue'
import { IconPanelLeftOutline16, IconSearchOutline16, NewChatIcon } from '@/components/base/icons'
import { useTranslate } from '@/i18n'
import { useSettingsStore } from '@/stores/settings'
import { newChat } from '@/services/chat'
import IconButton from '@/components/base/IconButton.vue'
import SessionSearch from './SessionSearch.vue'
import styles from './Sider.module.css'

/** 收起后左上角的按钮组：打开边栏 / 搜索对话 / 开启新对话 */
const t = useTranslate()
const settingsStore = useSettingsStore()
const searchOpen = ref(false)
</script>

<template>
  <div :class="styles.collapsed">
    <div :class="styles.collapsedGroup">
      <IconButton
        size="m"
        tone="primary"
        :icon="IconPanelLeftOutline16"
        :tooltip="t('expandSiderbarButton')"
        @click="settingsStore.setSiderCollapsed(false)"
      />
      <IconButton
        size="m"
        tone="primary"
        :icon="IconSearchOutline16"
        :tooltip="t('searchSessions')"
        :aria-expanded="searchOpen"
        @pointerdown.stop
        @click="searchOpen = !searchOpen"
      />
      <IconButton size="m" tone="primary" :icon="NewChatIcon" :tooltip="t('newChat')" @click="newChat" />
    </div>
    <SessionSearch :open="searchOpen" :on-close="() => (searchOpen = false)" />
  </div>
</template>
