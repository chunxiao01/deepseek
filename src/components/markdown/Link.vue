<script setup lang="ts">
import { computed } from 'vue'
import type { Link as LinkNode } from 'mdast'
import { sanitizeUrl } from './sanitizeUrl'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ node: LinkNode }>()

// 页内锚点、邮件地址显示链接文字。
const isPlainText = computed(
  () => props.node.url.startsWith('#') || props.node.url.startsWith('mailto:'),
)

// URL 解析失败时 href 为空，链接文字仍可显示。
const href = computed(() => sanitizeUrl(props.node.url))
</script>

<template>
  <slot v-if="isPlainText" />
  <a v-else :href="href" :title="node.title || undefined" target="_blank" rel="noreferrer">
    <slot />
  </a>
</template>
