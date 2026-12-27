<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import clsx from 'clsx'
import { useTranslate } from '@/i18n'
import { useIsMobile } from '@/composables/useViewport'
import { IconEditOutline16 } from '@/components/base/icons'
import { getFileViewType, isImage } from '@/services/attachments'
import { editMessage, retryUpload } from '@/services/chat'
import { stopReadAloud } from '@/services/speech'
import type { UserMessage as UserMessageType } from '@/services/chat'
import type { MessageVersions } from '@/services/chat'
import Button from '@/components/base/Button.vue'
import IconButton from '@/components/base/IconButton.vue'
import { useSettingsDialogStore } from '@/stores/settingsDialog'
import BranchSwitcher from './BranchSwitcher.vue'
import MessageFile from './MessageFile.vue'
import CopyButton from './CopyButton.vue'
import styles from './UserMessage.module.css'

const props = defineProps<{
  sessionId: string
  message: UserMessageType
  /** 回答因补传附件失败可重试时为该回答 id */
  retryUploadId: string | null
  isFirst: boolean
  isLast: boolean
  busy: boolean
  versions: MessageVersions
  onSelectVersion: (messageId: string, anchorTop: number) => void
}>()

const t = useTranslate()
const settingsDialogStore = useSettingsDialogStore()
const editing = ref(false)
const draft = ref(props.message.content)
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const isMobile = useIsMobile()
const canSend = computed(
  () => !props.busy && (draft.value.trim() !== '' || props.message.files.length > 0)
)
const hasDocumentFiles = computed(() =>
  props.message.files.some((file) => !isImage(getFileViewType(file.name))),
)

watch(
  [editing, draft],
  () => {
    const textarea = textareaRef.value
    if (editing.value && textarea) {
      textarea.style.height = 'auto'
      textarea.style.height = `${Math.min(textarea.scrollHeight, 202)}px`
    }
  },
  { immediate: true, flush: 'post' }
)

const sendEdit = () => {
  if (
    canSend.value &&
    settingsDialogStore.ensureApiKey() &&
    editMessage(props.sessionId, props.message.id, draft.value.trim())
  ) {
    stopReadAloud()
    editing.value = false
  }
}

const cancelEdit = () => {
  editing.value = false
}

const startEdit = () => {
  draft.value = props.message.content
  editing.value = true
}

const onInput = (event: Event) => {
  draft.value = (event.target as HTMLTextAreaElement).value
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.isComposing) {
    return
  }
  if (event.key === 'Escape') {
    editing.value = false
  } else if (
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !isMobile.value
  ) {
    event.preventDefault()
    sendEdit()
  }
}

const retryMessageUpload = () => {
  if (props.retryUploadId) {
    retryUpload(props.sessionId, props.retryUploadId)
  }
}
</script>

<template>
  <div :class="clsx(styles.container, isFirst && styles.isFirst)">
    <div
      v-if="message.files.length > 0"
      :class="
        clsx(
          styles.files,
          hasDocumentFiles && styles.filesWithDocuments
        )
      "
    >
      <MessageFile
        v-for="file in message.files"
        :key="file.id"
        :file="file"
        :on-retry="retryUploadId ? retryMessageUpload : null"
        :compact="hasDocumentFiles"
      />
    </div>
    <template v-if="editing">
      <div :class="styles.editor">
        <textarea
          ref="textareaRef"
          :class="styles.textarea"
          :aria-label="t('editMessage')"
          autofocus
          :rows="1"
          :value="draft"
          :disabled="busy"
          @input="onInput"
          @keydown="onKeydown"
        />
        <div :class="styles.editorActions">
          <Button size="s" variant="outlined" @click="cancelEdit">{{ t('cancel') }}</Button>
          <Button size="s" :disabled="!canSend" @click="sendEdit">{{ t('send') }}</Button>
        </div>
      </div>
    </template>
    <template v-else>
      <div v-if="message.content" :class="styles.bubble">{{ message.content }}</div>
      <div :class="styles.bottom">
        <div :class="clsx(styles.actions, isLast && styles.alwaysShow)">
          <CopyButton v-if="message.content" :text="message.content" />
          <IconButton
            :icon="IconEditOutline16"
            :tooltip="t('editMessage')"
            tooltip-placement="bottom"
            :disabled="busy"
            @click="startEdit"
          />
        </div>
        <BranchSwitcher :versions="versions" :disabled="busy" :on-select="onSelectVersion" />
      </div>
    </template>
  </div>
</template>
