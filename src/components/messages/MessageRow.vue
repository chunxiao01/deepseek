<script setup lang="ts">
import type {
  CompactError,
  CompactTask,
  Message,
  MessageVersions,
  SessionCompaction,
} from '@/services/chat'
import type { SelectMessageVersion } from '@/types/ui'
import UserMessage from './UserMessage.vue'
import AssistantMessage from './AssistantMessage.vue'
import CompactionMessage from './CompactionMessage.vue'

/** 单条消息及其附带的压缩状态；普通列表和虚拟列表共用同一渲染结构。 */
defineProps<{
  sessionId: string
  message: Message
  index: number
  lastIndex: number
  busy: boolean
  streaming: boolean
  uploadRetryId: string | null
  versions: MessageVersions
  onSelectVersion: SelectMessageVersion
  compactTask?: CompactTask
  compactError?: CompactError
  compaction?: SessionCompaction
  onStopCompact: () => void
  onRetryCompact: () => void
}>()
</script>

<template>
  <template v-if="message.role === 'user'">
    <UserMessage
      :session-id="sessionId"
      :message="message"
      :retry-upload-id="uploadRetryId"
      :is-first="index === 0"
      :is-last="index === lastIndex || index === lastIndex - 1"
      :busy="busy"
      :versions="versions"
      :on-select-version="onSelectVersion"
    />
  </template>
  <template v-else>
    <AssistantMessage
      :session-id="sessionId"
      :message="message"
      :is-last="index === lastIndex"
      :streaming="streaming && index === lastIndex"
      :busy="busy"
      :versions="versions"
      :on-select-version="onSelectVersion"
    />
  </template>
  <CompactionMessage
    v-if="compactTask && compactTask.upToId === message.id"
    status="pending"
    :rounds="compactTask.rounds"
    :on-stop="onStopCompact"
  />
  <CompactionMessage
    v-else-if="compactError && compactError.upToId === message.id"
    status="error"
    :rounds="compactError.rounds"
    :error="compactError"
    :on-retry="onRetryCompact"
  />
  <CompactionMessage
    v-else-if="compaction && compaction.upToId === message.id"
    status="done"
    :summary="compaction.summary"
    :created-at="compaction.createdAt"
    :rounds="compaction.rounds"
    :before-tokens="compaction.beforeTokens"
    :after-tokens="compaction.afterTokens"
  />
</template>
