<script setup lang="ts">
import clsx from 'clsx'
import { useAttrs, type Component } from 'vue'
import Tooltip from '@/components/base/Tooltip.vue'
import type { TooltipPlacement } from '@/components/base/Tooltip.vue'
import styles from './IconButton.module.css'

defineOptions({ inheritAttrs: false })

/**
 * xs 为 28px（图标 16px）、m 为 34px、xl 为 44px（图标 20px）。
 * tooltip 同时作为无障碍名称；没有 tooltip 的按钮通过 aria-label 提供名称。
 * icon 接收组件对象（与 icons 导出一致），需要给图标传 props 时用 #icon 插槽。
 */
type Props = {
  icon?: Component
  size?: 'xs' | 'm' | 'xl'
  tone?: 'tertiary' | 'primary'
  tooltip?: string
  tooltipPlacement?: TooltipPlacement
}

const props = defineProps<Props>()
const attrs = useAttrs()

const restAttrs = () => {
  const { class: _class, className: _className, ...rest } = attrs
  return rest
}

const buttonClass = () =>
  clsx(
    styles.button,
    styles[props.size ?? 'xs'],
    styles[props.tone ?? 'tertiary'],
    attrs.class as string | undefined,
    attrs.className as string | undefined
  )
</script>

<template>
  <Tooltip
    v-if="props.tooltip"
    :content="props.tooltip"
    :placement="props.tooltipPlacement"
  >
    <button
      type="button"
      :aria-label="props.tooltip"
      v-bind="restAttrs()"
      :class="buttonClass()"
    >
      <slot name="icon">
        <component
          :is="props.icon"
          v-if="props.icon"
        />
      </slot>
    </button>
  </Tooltip>
  <button
    v-else
    type="button"
    :aria-label="props.tooltip"
    v-bind="restAttrs()"
    :class="buttonClass()"
  >
    <slot name="icon">
      <component
        :is="props.icon"
        v-if="props.icon"
      />
    </slot>
  </button>
</template>
