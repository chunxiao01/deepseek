<script setup lang="ts">
import { computed, type Component } from 'vue'
import { storeToRefs } from 'pinia'
import clsx from 'clsx'
import { useTranslate, type TranslationKey } from '@/i18n'
import { useSettingsStore, type ThemePreference } from '@/stores/settings'
import {
  IconDarkOutline16,
  IconFollowsystemOutline16,
  IconLightOutline16,
} from '@/components/base/icons'
import styles from './Settings.module.css'

/**
 * 主题项：标题下方浅色 / 深色 / 跟随系统三个选块。
 * 与下方语言选项连续排列。
 */
const t = useTranslate()
const settingsStore = useSettingsStore()
const { themePreference } = storeToRefs(settingsStore)
const label = computed(() => t('avatarMenuSettingsDialogThemeItemLabel'))

const themeOptions: { value: ThemePreference; label: TranslationKey; icon: Component }[] = [
  {
    value: 'light',
    label: 'avatarMenuSettingsDialogThemeSelectLightOption',
    icon: IconLightOutline16,
  },
  {
    value: 'dark',
    label: 'avatarMenuSettingsDialogThemeSelectDarkOption',
    icon: IconDarkOutline16,
  },
  {
    value: 'system',
    label: 'avatarMenuSettingsDialogThemeSelectSystemOption',
    icon: IconFollowsystemOutline16,
  },
]
</script>

<template>
  <div :class="styles.theme">
    {{ label }}
    <div role="radiogroup" :aria-label="label" :class="styles.themeOptions">
      <button
        v-for="option in themeOptions"
        :key="option.value"
        type="button"
        role="radio"
        :aria-checked="themePreference === option.value"
        :class="
          clsx(styles.themeOption, themePreference === option.value && styles.themeOptionSelected)
        "
        @click="settingsStore.setThemePreference(option.value)"
      >
        <component :is="option.icon" />
        {{ t(option.label) }}
      </button>
    </div>
  </div>
</template>
