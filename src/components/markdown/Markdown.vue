<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import clsx from 'clsx'
import type { Source } from '@/services/chat'
import { toMdAst } from '@/services/markdown'
import { useScrollToBottom } from '@/composables/useScrollToBottom'
import { useThrottleMarkdownRender } from '@/composables/useThrottleMarkdownRender'
import MarkdownAstRenderer from './MarkdownAstRenderer.vue'
import './markdown.css'
import './highlight.css'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  content: string
  loading: boolean
  cacheKey: string
  className?: string
  disableLink: boolean
  sources?: Source[]
}>()

const attrs = useAttrs()

const scrollToBottom = useScrollToBottom()
const throttledMarkdown = useThrottleMarkdownRender(
  () => props.content,
  () => props.loading,
)
const ast = computed(() =>
  throttledMarkdown.value
    ? toMdAst(throttledMarkdown.value, { sources: props.sources, disableLink: props.disableLink })
    : null,
)

const mergedClassName = () => clsx(props.className, attrs.class as string | undefined)
</script>

<template>
  <MarkdownAstRenderer
    v-if="ast"
    :key="cacheKey"
    :class-name="mergedClassName()"
    :ast="ast"
    :loading="loading"
    :on-update="scrollToBottom"
  />
</template>
