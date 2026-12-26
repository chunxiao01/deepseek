<script lang="ts">
import type { Component } from 'vue'

export type MenuOption = {
  key: string
  label: string
  /** 图标组件对象（icons 导出的 .vue 组件），例如 `icon: IconEditOutline16` */
  icon: Component
  danger?: boolean
  onSelect: () => void
}
</script>

<script setup lang="ts">
import clsx from 'clsx'
import { ref } from 'vue'
import {
  anchoredPositionStyle,
  useAnchoredPosition,
  useDismiss,
} from '@/composables/useAnchoredPosition'
import styles from './Menu.module.css'

defineOptions({ inheritAttrs: false })

type Props = {
  options: MenuOption[]
}

/** 点击触发，向下展开；点外部或 Esc 关闭。触发元素通过 #trigger 作用域插槽提供 */
const props = defineProps<Props>()
const open = ref(false)

const close = () => {
  open.value = false
}
const toggle = () => {
  open.value = !open.value
}

// 左侧对齐并再左移 5px，让菜单文字与触发元素图标对齐
const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
  open,
  { align: 'start', alignOffset: -5, offset: 4 }
)
useDismiss(open, [anchorRef, floatingRef], close)

const selectOption = (option: MenuOption) => {
  open.value = false
  option.onSelect()
}
</script>

<template>
  <span
    ref="anchorRef"
    :class="styles.anchor"
  >
    <slot
      name="trigger"
      :open="open"
      :toggle="toggle"
    >
      <slot
        :open="open"
        :toggle="toggle"
      />
    </slot>
  </span>
  <Teleport
    v-if="open"
    to="body"
  >
    <div
      ref="floatingRef"
      :class="styles.menu"
      :style="anchoredPositionStyle(position)"
      role="menu"
    >
      <div
        v-for="option in props.options"
        :key="option.key"
        role="menuitem"
        :class="clsx(styles.option, option.danger && styles.danger)"
        @click="selectOption(option)"
      >
        <span :class="styles.icon"><component :is="option.icon" /></span>{{ option.label }}
      </div>
    </div>
  </Teleport>
</template>
