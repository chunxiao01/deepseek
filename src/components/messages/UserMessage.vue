<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import clsx from 'clsx'
import { useTranslate } from '@/i18n'
import { useIsMobile } from '@/composables/useViewport'
import {
  IconChevronDownOutline14,
  IconCopyOutline16,
  IconEditOutline16,
  IconShareOutline16,
  IconTextSelectOutline16,
} from '@/components/base/icons'
import { getFileViewType, isImage } from '@/services/attachments'
import { editMessage, retryUpload } from '@/services/chat'
import { stopReadAloud } from '@/services/speech'
import type { UserMessage as UserMessageType } from '@/services/chat'
import type { MessageVersions } from '@/services/chat'
import Button from '@/components/base/Button.vue'
import IconButton from '@/components/base/IconButton.vue'
import { useSettingsDialogStore } from '@/stores/settingsDialog'
import { useToastStore } from '@/stores/toast'
import { useDismiss } from '@/composables/useAnchoredPosition'
import { useLongPress } from '@/composables/useLongPress'
import { useBackHandler } from '@/composables/useBackHandler'
import { copyText as copyToClipboard } from '@/utils/clipboard'
import BranchSwitcher from './BranchSwitcher.vue'
import MessageFile from './MessageFile.vue'
import CopyButton from './CopyButton.vue'
import MessageActionMenu from './MessageActionMenu.vue'
import IdentityHeader from './IdentityHeader.vue'
import type { MessageMenuItem } from './messageMenu'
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
const toastStore = useToastStore()
const editing = ref(false)
const draft = ref(props.message.content)
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const bubbleRef = ref<HTMLElement | null>(null)
const bubbleOverflow = ref(false)
const bubbleCollapsed = ref(false)
let bubbleObserver: ResizeObserver | null = null
let bubbleInitialized = false
const selecting = ref(false)
const actionMenuAt = ref<{ x: number; y: number } | null>(null)
const isMobile = useIsMobile()
const canSend = computed(
  () => !props.busy && (draft.value.trim() !== '' || props.message.files.length > 0)
)
const hasDocumentFiles = computed(() =>
  props.message.files.some((file) => !isImage(getFileViewType(file.name))),
)

/** 24px 行高 × 8 行 + 上下各 10px 气泡内边距。 */
const BUBBLE_PREVIEW_HEIGHT = 24 * 8 + 20
const measureBubble = () => {
  const bubble = bubbleRef.value
  if (!bubble) {
    return
  }
  // 折叠时 scrollHeight 仍是完整内容高度，所以这个判断在两种状态下都稳定。
  bubbleOverflow.value = bubble.scrollHeight > BUBBLE_PREVIEW_HEIGHT + 1
  if (!bubbleOverflow.value) {
    bubbleCollapsed.value = false
    return
  }
  if (!bubbleInitialized) {
    bubbleInitialized = true
    bubbleCollapsed.value = true
  }
}
watch(
  bubbleRef,
  (bubble) => {
    bubbleObserver?.disconnect()
    bubbleObserver = null
    if (!bubble) {
      return
    }
    bubbleObserver = new ResizeObserver(measureBubble)
    bubbleObserver.observe(bubble)
    measureBubble()
  },
  { flush: 'post' }
)
onBeforeUnmount(() => bubbleObserver?.disconnect())

const toggleBubble = () => {
  bubbleCollapsed.value = !bubbleCollapsed.value
}
const onBubbleClick = () => {
  if (bubbleCollapsed.value && !selecting.value) {
    bubbleCollapsed.value = false
  }
}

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

const copyMessage = async () => {
  if (!props.message.content) {
    return
  }
  if (await copyToClipboard(props.message.content)) {
    toastStore.show({ key: 'copied' })
  } else {
    toastStore.show({ key: 'copyFailed' })
  }
}

const shareMessage = async () => {
  if (!props.message.content) {
    return
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: props.message.content })
      return
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return
      }
    }
  }
  if (await copyToClipboard(props.message.content)) {
    toastStore.show({ key: 'shareCopied' })
  } else {
    toastStore.show({ key: 'copyFailed' })
  }
}

useDismiss(selecting, [bubbleRef], () => {
  selecting.value = false
  window.getSelection()?.removeAllRanges()
})
useBackHandler(() => {
  if (selecting.value) {
    selecting.value = false
    window.getSelection()?.removeAllRanges()
    return true
  }
  if (editing.value) {
    cancelEdit()
    return true
  }
  return false
}, 500)

const beginTextSelection = async () => {
  if (!props.message.content) {
    return
  }
  selecting.value = true
  window.getSelection()?.removeAllRanges()
  toastStore.show({ key: 'selectTextHint' })
}

const menuItems = computed<MessageMenuItem[]>(() => [
  { key: 'copy', label: t('copy'), icon: IconCopyOutline16, disabled: !props.message.content },
  {
    key: 'select',
    label: t('selectText'),
    icon: IconTextSelectOutline16,
    disabled: !props.message.content,
  },
  {
    key: 'edit',
    label: t('modify'),
    icon: IconEditOutline16,
    divider: true,
    disabled: props.busy,
  },
  { key: 'share', label: t('share'), icon: IconShareOutline16, disabled: !props.message.content },
])

const longPress = useLongPress(
  (x, y) => {
    actionMenuAt.value = { x, y }
  },
  {
    enabled: () => !selecting.value && !editing.value && Boolean(props.message.content),
  }
)

const onActionMenuSelect = (key: string) => {
  actionMenuAt.value = null
  if (key === 'copy') {
    void copyMessage()
  } else if (key === 'select') {
    void beginTextSelection()
  } else if (key === 'edit') {
    startEdit()
  } else if (key === 'share') {
    void shareMessage()
  }
}
</script>

<template>
  <div
    :class="
      clsx(
        styles.container,
        isFirst && styles.isFirst,
        selecting && styles.selectingText
      )
    "
  >
    <IdentityHeader role="user" align="end" />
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
      <div
        v-if="message.content"
        ref="bubbleRef"
        :class="[
          styles.bubble,
          bubbleOverflow && styles.bubbleCollapsible,
          bubbleCollapsed && styles.bubbleCollapsed,
        ]"
        @pointerdown="longPress.onPointerdown"
        @pointermove="longPress.onPointermove"
        @pointerup="longPress.onPointerup"
        @pointercancel="longPress.onPointercancel"
        @contextmenu="longPress.onContextmenu"
        @click="onBubbleClick"
      >
        {{ message.content }}
        <button
          v-if="bubbleOverflow"
          type="button"
          :class="styles.bubbleToggle"
          :aria-label="t(bubbleCollapsed ? 'expandInput' : 'collapseInput')"
          :aria-expanded="!bubbleCollapsed"
          @pointerdown.stop
          @click.stop="toggleBubble"
        >
          <IconChevronDownOutline14
            :class="[styles.bubbleToggleIcon, !bubbleCollapsed && styles.bubbleToggleIconUp]"
          />
        </button>
      </div>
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
    <MessageActionMenu
      :open="actionMenuAt !== null"
      :x="actionMenuAt?.x ?? 0"
      :y="actionMenuAt?.y ?? 0"
      :items="menuItems"
      @select="onActionMenuSelect"
      @close="actionMenuAt = null"
    />
  </div>
</template>
