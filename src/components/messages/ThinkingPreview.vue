<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Markdown from '@/components/markdown/Markdown.vue'
import styles from './ThinkingPreview.module.css'

const props = defineProps<{
  content: string
  loading: boolean
  cacheKey: string
  follow: boolean
}>()

const viewportRef = ref<HTMLDivElement | null>(null)
const contentRef = ref<HTMLDivElement | null>(null)
let resizeObserver: ResizeObserver | undefined
let pinFrame = 0

const cancelPin = () => {
  if (pinFrame) {
    cancelAnimationFrame(pinFrame)
    pinFrame = 0
  }
}

/** 思考输出期间让预览区域内部跟随到最新一行，外层页面保持稳定。 */
const pinToLatest = () => {
  if (pinFrame) {
    return
  }
  pinFrame = requestAnimationFrame(() => {
    pinFrame = 0
    const viewport = viewportRef.value
    if (!viewport || !props.follow) {
      return
    }
    viewport.scrollTop = viewport.scrollHeight
  })
}

const disconnectObserver = () => {
  resizeObserver?.disconnect()
  resizeObserver = undefined
}

const observePreview = () => {
  disconnectObserver()
  const viewport = viewportRef.value
  if (!viewport) {
    return
  }
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(pinToLatest)
    resizeObserver.observe(viewport)
    if (contentRef.value) {
      resizeObserver.observe(contentRef.value)
    }
  }
  pinToLatest()
}

onMounted(observePreview)
onBeforeUnmount(() => {
  disconnectObserver()
  cancelPin()
})

watch(
  [() => props.content, () => props.follow],
  async () => {
    await nextTick()
    observePreview()
  },
  { flush: 'post' }
)
</script>

<template>
  <div ref="viewportRef" :class="styles.viewport">
    <div ref="contentRef" :class="styles.content">
      <Markdown
        :content="content"
        :loading="loading"
        :cache-key="cacheKey"
        :disable-link="true"
      />
    </div>
  </div>
</template>
