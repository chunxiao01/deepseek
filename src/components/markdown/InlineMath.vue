<script setup lang="ts">
import { useMathHtml } from './useMathHtml'

const props = defineProps<{ value: string }>()

const result = useMathHtml(() => props.value, true)
</script>

<template>
  <template v-if="result.renderMode === 'fallback'">{{ result.html }}</template>
  <span v-else class="katex" v-html="result.html"></span>
</template>
