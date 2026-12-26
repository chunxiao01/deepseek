<script setup lang="ts">
import { useMathHtml } from './useMathHtml'

const props = defineProps<{ value: string }>()

const result = useMathHtml(() => props.value, false)
</script>

<template>
  <p v-if="result.renderMode === 'fallback'" class="ds-markdown-paragraph">{{ result.html }}</p>
  <span v-else class="katex-display ds-markdown-math">
    <span class="katex" v-html="result.html"></span>
  </span>
</template>
