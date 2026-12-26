<script setup lang="ts">
import type { Source } from '@/services/chat'
import HoverCard from './HoverCard.vue'
import SourceCard from './SourceCard.vue'

const props = defineProps<{ source: Source }>()

const open = (event: MouseEvent) => {
  event.preventDefault()
  event.stopPropagation()
  window.open(props.source.url, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <HoverCard>
    <template #trigger="{ domRef, domProps }">
      <span :ref="domRef" class="ds-markdown-cite" v-bind="domProps" role="link" @click="open">
        {{ source.index }}
      </span>
    </template>
    <SourceCard :source="source" />
  </HoverCard>
</template>
