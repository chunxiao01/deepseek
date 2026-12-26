<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import Button from '@/components/base/Button.vue'
import {
  MAX_COMPACT_RETAIN_PERCENT,
  MAX_CONTEXT_LIMIT,
  MIN_COMPACT_RETAIN_PERCENT,
  MIN_CONTEXT_LIMIT,
  resetContextSettings,
  setAutoCompact,
  setCompactRetainPercent,
  setCompactThreshold,
  setContextLimit,
  setSafetyCheck,
  useSettingsStore,
} from '@/stores/settings'
import NumberSetting from './NumberSetting.vue'
import SwitchSetting from './SwitchSetting.vue'
import styles from './Settings.module.css'

/** 安全审核与上下文压缩；默认值与设置层保持一致。 */
const t = useTranslate()
const { safetyCheck, autoCompact, contextLimit, compactThreshold, compactRetainPercent } =
  storeToRefs(useSettingsStore())
</script>

<template>
  <SwitchSetting
    :label="t('settingsSafetyCheck')"
    :description="t('settingsSafetyCheckDescription')"
    :checked="safetyCheck"
    :on-change="setSafetyCheck"
  />
  <SwitchSetting
    :label="t('settingsAutoCompact')"
    :description="t('settingsAutoCompactDescription')"
    :checked="autoCompact"
    :on-change="setAutoCompact"
  />
  <NumberSetting
    :label="t('settingsContextLimit')"
    :description="t('settingsContextLimitDescription')"
    :value="contextLimit"
    :min="MIN_CONTEXT_LIMIT"
    :max="MAX_CONTEXT_LIMIT"
    :step="1000"
    :on-change="setContextLimit"
  />
  <NumberSetting
    :label="t('settingsCompactThreshold')"
    :description="t('settingsCompactThresholdDescription')"
    :value="compactThreshold"
    :min="1"
    :max="contextLimit - 1"
    :step="1000"
    :on-change="setCompactThreshold"
  />
  <NumberSetting
    :label="t('settingsCompactRetainPercent')"
    :description="t('settingsCompactRetainPercentDescription')"
    :value="compactRetainPercent"
    :min="MIN_COMPACT_RETAIN_PERCENT"
    :max="MAX_COMPACT_RETAIN_PERCENT"
    :step="1"
    :on-change="setCompactRetainPercent"
  />
  <div :class="styles.contextActions">
    <Button variant="outlined" size="m" @click="resetContextSettings()">
      {{ t('settingsRestoreContextDefaults') }}
    </Button>
  </div>
</template>
