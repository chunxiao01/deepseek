<script setup lang="ts" generic="T extends string">
import clsx from 'clsx'
import { computed, ref, useAttrs } from 'vue'
import {
  anchoredPositionStyle,
  useAnchoredPosition,
  useDismiss,
} from '@/composables/useAnchoredPosition'
import { useBackHandler } from '@/composables/useBackHandler'
import { IconCheckOutline16, IconChevronDownOutline14 } from '@/components/base/icons'
import type { SelectOption } from '@/types/ui'
import styles from './Select.module.css'

defineOptions({ inheritAttrs: false })

type Props = {
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  placeholder?: string
  ariaLabel?: string
  /** 旧调用方用 className；attrs.class 也合并到触发器上 */
  className?: string
  disabled?: boolean
}

/**
 * 胶囊形选择器：触发器高 36px、圆角 18px、浅灰底，下拉菜单选中项右侧打勾；
 * 点外部或 Esc 关闭。value 不匹配任何选项时触发器显示 placeholder。
 */
const props = defineProps<Props>()
const attrs = useAttrs()
const open = ref(false)

const current = computed(() => props.options.find((option) => option.value === props.value))

// 菜单贴右侧展开，最多 320px 高，超出在菜单内滚动
const { anchorRef, floatingRef, position } = useAnchoredPosition<
  HTMLButtonElement,
  HTMLDivElement
>(open, { align: 'end', maxHeight: 320, minSpace: 160 })

// Esc 只关菜单，不让外层弹窗一起关闭
useDismiss(
  open,
  [anchorRef, floatingRef],
  () => {
    open.value = false
  },
  { captureEscape: true }
)
useBackHandler(() => {
  if (!open.value) {
    return false
  }
  open.value = false
  return true
}, 1050)

const select = (value: T) => {
  open.value = false
  props.onChange(value)
}

const triggerClass = () =>
  clsx(styles.trigger, open.value && styles.open, props.className, attrs.class as string | undefined)
</script>

<template>
  <button
    ref="anchorRef"
    type="button"
    :class="triggerClass()"
    :aria-label="props.ariaLabel"
    aria-haspopup="listbox"
    :aria-expanded="open"
    :disabled="props.disabled ?? false"
    @click="open = !open"
  >
    <span
      v-if="current"
      :lang="current.lang"
    >{{ current.label }}</span>
    <span
      v-else
      :class="styles.placeholder"
    >{{ props.placeholder }}</span>
    <span :class="styles.arrow">
      <IconChevronDownOutline14 />
    </span>
  </button>
  <Teleport
    v-if="open && !props.disabled"
    to="body"
  >
    <div
      ref="floatingRef"
      :class="styles.menu"
      :style="anchoredPositionStyle(position)"
      role="listbox"
      :aria-label="props.ariaLabel"
    >
      <div
        v-for="option in props.options"
        :key="option.value"
        role="option"
        :lang="option.lang"
        :aria-selected="option.value === props.value"
        :class="styles.option"
        @click="select(option.value)"
      >
        <span>{{ option.label }}</span>
        <IconCheckOutline16 v-if="option.value === props.value" />
      </div>
    </div>
  </Teleport>
</template>
