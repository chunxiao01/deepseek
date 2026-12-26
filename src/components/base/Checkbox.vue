<script setup lang="ts">
import clsx from 'clsx'
import { IconCheckOutline16 } from '@/components/base/icons'
import styles from './Checkbox.module.css'

defineOptions({ inheritAttrs: false })

type Props = {
  checked: boolean
  indeterminate?: boolean
  onChange: (checked: boolean) => void
  ariaLabel: string
  disabled?: boolean
}

const props = defineProps<Props>()
</script>

<template>
  <button
    type="button"
    role="checkbox"
    :aria-checked="props.indeterminate ? 'mixed' : props.checked"
    :aria-label="props.ariaLabel"
    :class="clsx(styles.checkbox, (props.checked || props.indeterminate) && styles.checked)"
    :disabled="props.disabled ?? false"
    @click="props.onChange(!props.checked)"
  >
    <span
      v-if="props.indeterminate"
      :class="styles.dash"
    />
    <IconCheckOutline16 v-else-if="props.checked" />
  </button>
</template>
