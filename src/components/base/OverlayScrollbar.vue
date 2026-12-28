<script setup lang="ts">
import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import styles from './OverlayScrollbar.module.css'

/**
 * 轻量悬浮滚动条：不占用布局空间，不接管原生滚动；
 * 只在容器实际滚动时出现，停止滚动一小段时间后淡出。
 * 覆盖层需要放在与滚动容器同尺寸的定位父元素内。
 */
const props = withDefaults(
  defineProps<{
    target: () => HTMLElement | null
    axis?: 'y' | 'x' | 'both'
    hideDelay?: number
    minThumb?: number
    /** 滑块最大长度，避免长内容时滑块按比例变得过长。 */
    maxThumb?: number
  }>(),
  { axis: 'y', hideDelay: 900, minThumb: 20, maxThumb: 48 }
)

const visible = ref(false)
const hasY = ref(false)
const hasX = ref(false)
const thumbY = reactive({ top: 0, height: 0 })
const thumbX = reactive({ left: 0, width: 0 })

let current: HTMLElement | null = null
let hideTimer: ReturnType<typeof setTimeout> | undefined
let observer: ResizeObserver | undefined
let lastTop = 0
let lastLeft = 0

const clearHide = () => {
  if (hideTimer !== undefined) {
    clearTimeout(hideTimer)
    hideTimer = undefined
  }
}

const scheduleHide = () => {
  clearHide()
  hideTimer = setTimeout(() => {
    hideTimer = undefined
    visible.value = false
  }, props.hideDelay)
}

const update = () => {
  const el = current
  if (!el) {
    return
  }
  const cw = el.clientWidth
  const ch = el.clientHeight
  const sw = el.scrollWidth
  const sh = el.scrollHeight
  const y = (props.axis === 'y' || props.axis === 'both') && ch > 0 && sh > ch + 1
  const x = (props.axis === 'x' || props.axis === 'both') && cw > 0 && sw > cw + 1
  hasY.value = y
  hasX.value = x
  if (y) {
    const height = Math.min(
      ch,
      Math.min(props.maxThumb, Math.max(props.minThumb, (ch * ch) / sh))
    )
    const range = sh - ch
    const top = range > 0 ? (el.scrollTop / range) * (ch - height) : 0
    thumbY.height = Math.round(height * 100) / 100
    thumbY.top = Math.round(Math.min(ch - height, Math.max(0, top)) * 100) / 100
  }
  if (x) {
    const width = Math.min(
      cw,
      Math.min(props.maxThumb, Math.max(props.minThumb, (cw * cw) / sw))
    )
    const range = sw - cw
    const left = range > 0 ? (el.scrollLeft / range) * (cw - width) : 0
    thumbX.width = Math.round(width * 100) / 100
    thumbX.left = Math.round(Math.min(cw - width, Math.max(0, left)) * 100) / 100
  }
}

const onScroll = () => {
  const el = current
  if (!el) {
    return
  }
  const moved = el.scrollTop !== lastTop || el.scrollLeft !== lastLeft
  lastTop = el.scrollTop
  lastLeft = el.scrollLeft
  update()
  if (!hasY.value && !hasX.value) {
    visible.value = false
    clearHide()
    return
  }
  if (moved) {
    visible.value = true
    scheduleHide()
  }
}

const detach = () => {
  clearHide()
  visible.value = false
  observer?.disconnect()
  observer = undefined
  if (current) {
    current.removeEventListener('scroll', onScroll)
  }
  current = null
  hasY.value = false
  hasX.value = false
}

const attach = (el: HTMLElement | null) => {
  if (el === current) {
    return
  }
  detach()
  current = el
  if (!current) {
    return
  }
  lastTop = current.scrollTop
  lastLeft = current.scrollLeft
  current.addEventListener('scroll', onScroll, { passive: true })
  observer = new ResizeObserver(update)
  observer.observe(current)
  update()
}

watch(() => props.target(), attach, { immediate: true })
onBeforeUnmount(detach)
</script>

<template>
  <div :class="styles.root" aria-hidden="true">
    <div
      v-if="hasY"
      :class="[styles.thumb, styles.thumbY, visible && styles.visible]"
      :style="{ top: `${thumbY.top}px`, height: `${thumbY.height}px` }"
    />
    <div
      v-if="hasX"
      :class="[styles.thumb, styles.thumbX, visible && styles.visible]"
      :style="{ left: `${thumbX.left}px`, width: `${thumbX.width}px` }"
    />
  </div>
</template>
