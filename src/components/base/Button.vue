<script setup lang="ts">
import clsx from 'clsx'
import { useAttrs } from 'vue'
import styles from './Button.module.css'

defineOptions({ inheritAttrs: false })

type Props = {
  variant?: 'primary' | 'outlined' | 'danger' | 'dangerOutlined'
  size?: 'l' | 'm' | 's'
  block?: boolean
}

const props = defineProps<Props>()
const attrs = useAttrs()

/** 旧调用方会把 class 拆成 className 传入，与 attrs.class 一起合并，且不要落到 DOM 属性上 */
const restAttrs = () => {
  const { class: _class, className: _className, ...rest } = attrs
  return rest
}

const buttonClass = () =>
  clsx(
    styles.button,
    styles[props.variant ?? 'primary'],
    styles[props.size ?? 'l'],
    props.block && styles.block,
    attrs.class as string | undefined,
    attrs.className as string | undefined
  )
</script>

<template>
  <button
    type="button"
    v-bind="restAttrs()"
    :class="buttonClass()"
  >
    <slot />
  </button>
</template>