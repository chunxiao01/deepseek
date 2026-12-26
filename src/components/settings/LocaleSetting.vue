<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import Select from '@/components/base/Select.vue'
import { useSettingsStore, type Locale } from '@/stores/settings'
import SettingCell from './SettingCell.vue'

const t = useTranslate()
const settingsStore = useSettingsStore()
const { locale } = storeToRefs(settingsStore)

const localeOptions = computed<{ value: Locale; label: string; lang: string }[]>(() => [
  { value: 'zh-CN', label: t('settingsLocaleZhCN'), lang: 'zh-CN' },
  { value: 'en-US', label: t('settingsLocaleEnUS'), lang: 'en' },
])
</script>

<template>
  <SettingCell :label="t('settingsLocalePreference')" :status="null">
    <template #action>
      <Select
        :ariaLabel="t('settingsLocalePreference')"
        :value="locale"
        :options="localeOptions"
        :on-change="settingsStore.setLocale"
      />
    </template>
  </SettingCell>
</template>
