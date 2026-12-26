<script setup lang="ts">
import type { DraftAttachment } from '@/stores/drafts'
import DraftAttachmentItem from './DraftAttachmentItem.vue'
import styles from './ChatInput.module.css'

/** 列表只随草稿附件变化更新；每张卡片独立订阅自己的上传状态。 */
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  items: DraftAttachment[]
  onRetry: (id: string) => void
  onRemove: (id: string) => void
}>()
</script>

<template>
  <div v-if="props.items.length > 0" :class="styles.attachments">
    <DraftAttachmentItem
      v-for="item in props.items"
      :key="item.id"
      :item="item"
      :on-retry="() => props.onRetry(item.id)"
      :on-remove="() => props.onRemove(item.id)"
    />
  </div>
</template>
