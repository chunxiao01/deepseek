<script setup lang="ts">
import { IconPanelLeftOutline16, NewChatIcon } from '@/components/base/icons'
import { useTranslate } from '@/i18n'
import { useSettingsStore } from '@/stores/settings'
import { newChat } from '@/services/chat'
import IconButton from '@/components/base/IconButton.vue'
import styles from './Sider.module.css'

/** 收起后左上角的按钮组 */
const t = useTranslate()
const settingsStore = useSettingsStore()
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
      <IconButton size="m" tone="primary" :icon="NewChatIcon" :tooltip="t('newChat')" @click="newChat" />
    </div>
  </div>
</template>
