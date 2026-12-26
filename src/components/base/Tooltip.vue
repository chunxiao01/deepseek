<script lang="ts">
export type TooltipPlacement = 'top' | 'bottom'
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, watch, type CSSProperties } from 'vue'
import { useIsMobile } from '@/composables/useViewport'
import {
  anchoredPositionStyle,
  useAnchoredPosition,
  useDelayedOpen,
} from '@/composables/useAnchoredPosition'
import styles from './Tooltip.module.css'

defineOptions({ inheritAttrs: false })

const ENTER_DELAY = 100
const HIDDEN_STYLE: CSSProperties = { top: '0px', left: '0px', visibility: 'hidden' }

type Props = {
  content?: string
  placement?: TooltipPlacement
}

/**
 * 悬停 100ms 后出现，离开立即消失，移动端不显示。
 * 触发元素外包一层 display: contents，不影响布局。
 */
const props = defineProps<Props>()

const isMobile = useIsMobile()
const { open, setOpen, schedule, cancel } = useDelayedOpen()
const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
  open,
  {
    side: props.placement ?? 'top',
    align: 'center',
    measureFirstChild: true,
    measureKey: () => props.content,
  }
)

onBeforeUnmount(() => cancel())

// 滚动时收起提示。
watch(open, (isOpen, _previous, onCleanup) => {
  if (!isOpen) {
    return
  }
  const onScroll = () => setOpen(false)
  window.addEventListener('scroll', onScroll, true)
  onCleanup(() => window.removeEventListener('scroll', onScroll, true))
})

const visible = computed(() => open.value && !isMobile.value && Boolean(props.content))
</script>

<template>
  <span
    ref="anchorRef"
    :class="styles.trigger"
    @mouseenter="schedule(true, ENTER_DELAY)"
    @mouseleave="schedule(false, 0)"
  >
    <slot />
  </span>
  <Teleport
    v-if="visible"
    to="body"
  >
    <div
      ref="floatingRef"
      role="tooltip"
      :class="styles.tooltip"
      :style="anchoredPositionStyle(position) ?? HIDDEN_STYLE"
    >
      {{ props.content }}
    </div>
  </Teleport>
</template>
