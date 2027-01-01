<script setup lang="ts">
import Switch from '@/components/base/Switch.vue'
import SettingCell from './SettingCell.vue'

defineProps<{
  label: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}>()
</script>

<template>
  <SettingCell :label="label" :description="description" :status="null">
    <template #action>
      <Switch
        :checked="checked"
        :on-change="onChange"
        :ariaLabel="label"
        :disabled="disabled"
      />
    </template>
  </SettingCell>
</template>
