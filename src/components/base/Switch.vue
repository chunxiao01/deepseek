<script setup lang="ts">
import clsx from 'clsx'
import styles from './Switch.module.css'

defineOptions({ inheritAttrs: false })

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  ariaLabel: string
  disabled?: boolean
}

const props = defineProps<Props>()
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="props.checked"
    :aria-label="props.ariaLabel"
    :class="clsx(styles.switch, props.checked && styles.checked)"
    :disabled="props.disabled ?? false"
    @click="props.onChange(!props.checked)"
  >
    <span :class="styles.thumb" />
  </button>
</template>
