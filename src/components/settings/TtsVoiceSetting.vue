<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import Select from '@/components/base/Select.vue'
import { useSettingsStore } from '@/stores/settings'
import type { TtsVoice } from '@/services/api'
import SettingCell from './SettingCell.vue'

/** 朗读音色：stella（海星，女声）/ tide（暗潮，男声） */
const t = useTranslate()
const settingsStore = useSettingsStore()
const { ttsVoice } = storeToRefs(settingsStore)

const voiceOptions = computed<{ value: TtsVoice; label: string }[]>(() => [
  { value: 'stella', label: t('settingsTtsVoiceStella') },
  { value: 'tide', label: t('settingsTtsVoiceTide') },
])
</script>

<template>
  <SettingCell :label="t('settingsTtsVoice')" :status="null">
    <template #action>
      <Select
        :ariaLabel="t('settingsTtsVoice')"
        :value="ttsVoice"
        :options="voiceOptions"
        :on-change="settingsStore.setTtsVoice"
      />
    </template>
  </SettingCell>
</template>
