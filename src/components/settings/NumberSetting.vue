<script setup lang="ts">
import { ref, watch } from 'vue'
import { useTranslate } from '@/i18n'
import SettingCell from './SettingCell.vue'
import styles from './Settings.module.css'

/** 数字设置：输入过程中不落盘，失焦或回车时校验并提交。 */
const props = defineProps<{
  label: string
  description: string
  value: number
  min: number
  max: number
  step: number
  /** 输入框右侧单位，默认 token */
  unit?: string
  /** 紧凑宽度：用于只需 2 位数字的百分比设置 */
  compact?: boolean
  onChange: (value: number) => void
}>()

const t = useTranslate()
const draft = ref(String(props.value))

watch(
  () => props.value,
  (value) => {
    draft.value = String(value)
  },
)

const commit = () => {
  const parsed = Number(draft.value)
  if (draft.value.trim() === '' || !Number.isFinite(parsed)) {
    draft.value = String(props.value)
    return
  }
  const next = Math.min(props.max, Math.max(props.min, Math.round(parsed)))
  draft.value = String(next)
  props.onChange(next)
}

const onInput = (event: Event) => {
  draft.value = (event.target as HTMLInputElement).value
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    commit()
  }
}
</script>

<template>
  <SettingCell :label="label" :description="description" :status="null">
    <template #action>
      <div :class="[styles.numberField, props.compact && styles.numberFieldCompact]">
        <input
          :class="styles.numberInput"
          type="number"
          inputmode="numeric"
          :aria-label="label"
          :value="draft"
          :min="min"
          :max="max"
          :step="step"
          @input="onInput"
          @blur="commit"
          @keydown="onKeydown"
        />
        <span :class="styles.unit">{{ unit ?? t('settingsTokenUnit') }}</span>
      </div>
    </template>
  </SettingCell>
</template>
