<script setup lang="ts">
import { computed, onMounted, useAttrs, watch } from 'vue'
import clsx from 'clsx'
import type { BlockContent, DefinitionContent, Root } from 'mdast'
import { MarkdownAstContent } from './markdownAst'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    ast: Root
    className?: string
    loading?: boolean
    /** 渲染更新之后触发 -> 进行页面滚动 */
    onUpdate: () => void
  }>(),
  { loading: false },
)

const attrs = useAttrs()

const rootClass = () => clsx('ds-markdown', props.className, attrs.class as string | undefined)

const blockNodes = computed(
  () => props.ast.children as Array<BlockContent | DefinitionContent>,
)

onMounted(() => {
  props.onUpdate()
})

watch(
  () => props.ast.children,
  () => {
    props.onUpdate()
  },
  { flush: 'post' },
)
</script>

<template>
  <div :class="rootClass()">
    <MarkdownAstContent :nodes="blockNodes" :loading="loading" />
  </div>
</template>
