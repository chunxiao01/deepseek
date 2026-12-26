<script setup lang="ts">
import type { ComponentPublicInstance, CSSProperties } from 'vue'
import {
  anchoredPositionStyle,
  useAnchoredPosition,
  useDelayedOpen,
} from '@/composables/useAnchoredPosition'
import styles from './HoverCard.module.css'

const ENTER_DELAY = 300
const LEAVE_DELAY = 100
const GAP = 6

const HIDDEN_STYLE: CSSProperties = { top: '0px', left: '0px', visibility: 'hidden' }

const { open, schedule, cancel } = useDelayedOpen()
const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
  open,
  { align: 'center', offset: GAP }
)

const setAnchorRef = (el: Element | ComponentPublicInstance | null) => {
  anchorRef.value = el instanceof HTMLSpanElement ? el : null
}

const triggerProps = {
  onMouseenter: () => schedule(true, ENTER_DELAY),
  onMouseleave: () => schedule(false, LEAVE_DELAY),
}

defineSlots<{
  default?: () => unknown
  trigger?: (props: { domRef: typeof setAnchorRef; domProps: typeof triggerProps }) => unknown
}>()
</script>

<template>
  <slot name="trigger" :dom-ref="setAnchorRef" :dom-props="triggerProps" />
  <Teleport v-if="open" to="body">
    <div
      ref="floatingRef"
      :class="styles.card"
      :style="anchoredPositionStyle(position) ?? HIDDEN_STYLE"
      @mouseenter="cancel"
      @mouseleave="schedule(false, LEAVE_DELAY)"
    >
      <slot />
    </div>
  </Teleport>
</template>
