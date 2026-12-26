<script setup lang="ts">
import { computed } from 'vue'
import type { Image } from 'mdast'
import { sanitizeUrl } from './sanitizeUrl'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ node: Image }>()

const url = computed(() => sanitizeUrl(props.node.url))
</script>

<template>
  <a :href="url" :title="node.title ?? ''" target="_blank" rel="noreferrer">{{ url }}</a>
</template>
