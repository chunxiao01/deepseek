<script setup lang="ts">
import clsx from 'clsx'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import {
  IconChevronDownOutline14,
  IconPaperclipOutline16,
  IconRefreshOutline16,
  IconSendOutline16,
  IconStopFill16,
} from '@/components/base/icons'
import { useSettingsStore } from '@/stores/settings'
import { useIsMobile } from '@/composables/useViewport'
import {
  canContinueReply,
  compactSession,
  continueReply,
  getVisibleMessages,
  sendMessage,
  stopCompact,
  stopReply,
} from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import {
  EMPTY_DRAFT,
  prepareDraftMessage,
  useDraftsStore,
} from '@/stores/drafts'
import { stopReadAloud } from '@/services/speech'
import IconButton from '@/components/base/IconButton.vue'
import Tooltip from '@/components/base/Tooltip.vue'
import { useSettingsDialogStore } from '@/stores/settingsDialog'
import { useFileDrop } from '@/composables/useFileDrop'
import DragMask from './DragMask.vue'
import { useToastStore } from '@/stores/toast'
import { ACCEPT } from '@/services/attachments'
import { useUploadsStore } from '@/stores/attachments'
import DraftAttachments from './DraftAttachments.vue'
import { useVoiceInput } from '@/composables/useVoiceInput'
import VoiceButton from './VoiceButton.vue'
import Spectrum from './Spectrum.vue'
import ToggleSearchIcon from './ToggleSearchIcon.vue'
import ToggleThinkIcon from './ToggleThinkIcon.vue'
import { useTranslate } from '@/i18n'
import styles from './ChatInput.module.css'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
defineOptions({ inheritAttrs: false })

const props = defineProps<{ sessionId: string | null }>()

const t = useTranslate()
const sessionId = computed(() => props.sessionId)
const chatStore = useChatStore()
const settingsStore = useSettingsStore()
const draftsStore = useDraftsStore()
const settingsDialogStore = useSettingsDialogStore()
const toastStore = useToastStore()
const { importingHistory, streaming: streamingSessions, compacting: compactingSessions } =
  storeToRefs(chatStore)
const { thinking, search, locale } = storeToRefs(settingsStore)
const { drafts } = storeToRefs(draftsStore)
const { tasks } = storeToRefs(useUploadsStore())
const draft = computed(() => drafts.value.get(sessionId.value) ?? EMPTY_DRAFT)
const text = computed(() => draft.value.text)
const attachments = computed(() => draft.value.attachments)
const setText = (value: string) => draftsStore.setDraftText(sessionId.value, value)
const draftReady = computed(() => prepareDraftMessage(draft.value, tasks.value) !== null)
const streaming = computed(
  () => sessionId.value !== null && Object.hasOwn(streamingSessions.value, sessionId.value)
)
const compacting = computed(
  () => sessionId.value !== null && Object.hasOwn(compactingSessions.value, sessionId.value)
)
const busy = computed(() => streaming.value || compacting.value)
const latestMessage = computed(() => {
  const id = sessionId.value
  const session = id === null ? undefined : chatStore.sessionCache[id]
  return session ? getVisibleMessages(session).at(-1) : undefined
})
const recoverableNetwork = computed(() => {
  const message = latestMessage.value
  return !busy.value && message?.role === 'assistant' && message.status === 'error' &&
    canContinueReply(message)
})
const waitingForReply = computed(() => {
  if (!streaming.value) {
    return false
  }
  const message = latestMessage.value
  return (
    message?.role === 'assistant' &&
    message.status === 'pending' &&
    message.blocks.length === 0
  )
})
const isMobile = useIsMobile()
const fileInputRef = ref<HTMLInputElement | null>(null)
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const mirrorRef = ref<HTMLDivElement | null>(null)
const togglesRef = ref<HTMLDivElement | null>(null)
const longInput = ref(false)
const inputCollapsed = ref(false)

let toggleObserver: ResizeObserver | null = null

const updateToggleLabels = () => {
  toggleObserver?.disconnect()
  toggleObserver = null
  const toggles = togglesRef.value
  if (!toggles) {
    return
  }

  const updateLabels = () => {
    toggles.classList.remove(styles.collapsedToggles!)
    toggles.classList.toggle(styles.collapsedToggles!, toggles.scrollWidth > toggles.clientWidth)
  }

  updateLabels()
  const observer = new ResizeObserver(updateLabels)
  observer.observe(toggles)
  toggleObserver = observer
}

const measureLongInput = () => {
  const mirror = mirrorRef.value
  if (!mirror) {
    return
  }
  // mirror 末尾带一个换行，所以「超过 8 行」对应 9 行文本高度（9 × 24 + 12 顶部内边距）。
  longInput.value = mirror.scrollHeight > 228
  if (!longInput.value) {
    inputCollapsed.value = false
  }
}
const toggleInputCollapsed = () => {
  if (longInput.value) {
    inputCollapsed.value = !inputCollapsed.value
  }
}
watch(text, measureLongInput, { flush: 'post' })
onMounted(() => {
  updateToggleLabels()
  measureLongInput()
})
watch(locale, () => {
  updateToggleLabels()
  measureLongInput()
}, { flush: 'post' })
onBeforeUnmount(() => toggleObserver?.disconnect())

const acceptFiles = (files: File[]) => {
  if (files.length === 0 || chatStore.importingHistory || !settingsDialogStore.ensureApiKey()) {
    return
  }
  const error = draftsStore.addDraftFiles(sessionId.value, files, settingsStore.apiKey ?? '')
  if (error) {
    toastStore.show(error)
  }
}
const retryFile = (id: string) => {
  if (!chatStore.importingHistory && settingsDialogStore.ensureApiKey()) {
    draftsStore.retryDraftAttachment(sessionId.value, id, settingsStore.apiKey ?? '')
  }
}
const removeFile = (id: string) => {
  if (!chatStore.importingHistory) {
    draftsStore.removeDraftAttachment(sessionId.value, id)
  }
}
const dragging = useFileDrop(acceptFiles)

/** 转写结果插入到光标处，并把光标移到插入内容之后 */
const voice = useVoiceInput((transcript) => {
  const textarea = textareaRef.value
  const current = draftsStore.getDraft(sessionId.value).text
  const start = textarea?.selectionStart ?? current.length
  const end = textarea?.selectionEnd ?? current.length
  setText(current.slice(0, start) + transcript + current.slice(end))
  requestAnimationFrame(() => {
    textarea?.focus({ preventScroll: true })
    textarea?.setSelectionRange(start + transcript.length, start + transcript.length)
  })
})

// 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音；订阅开始事件也覆盖快速完成的导入。
const cancelVoice = voice.cancel
watch(
  () => chatStore.importingHistory,
  (now, previous) => {
    if (now && !previous) {
      cancelVoice()
    }
  },
  { flush: 'sync' }
)

// 移动端录音时用频谱替代输入框内容
const recording = computed(() => voice.status === 'recording')

// 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
const canSend = computed(
  () => !importingHistory.value && !busy.value && voice.status === 'idle' && draftReady.value
)

const focusInput = () => {
  if (isMobile.value) {
    textareaRef.value?.blur()
  } else {
    textareaRef.value?.focus()
  }
}

const send = () => {
  const id = sessionId.value
  if (chatStore.importingHistory || voice.status !== 'idle' || busy.value) {
    return
  }
  // 文本与上传完成态由提交动作读取最新快照，不使用上一次渲染的草稿。
    const currentDraft = draftsStore.getDraft(id)
  // /compact 在发送请求前拦截：不追加消息，直接压缩当前分支的上下文。
  if (currentDraft.text.trim() === '/compact') {
    if (currentDraft.attachments.length > 0) {
        toastStore.show({ key: 'compactAttachments', type: 'error' })
      return
    }
    if (id === null) {
        toastStore.show({ key: 'compactNoSession', type: 'error' })
      return
    }
      if (!settingsDialogStore.ensureApiKey()) {
      return
    }
    const result = compactSession(id)
    if (result === 'started') {
        draftsStore.clearDraft(id)
      stopReadAloud()
      focusInput()
    } else if (result === 'empty') {
        toastStore.show({ key: 'compactNothing', type: 'error' })
    } else if (result === 'busy') {
        toastStore.show({ key: 'compactBusy', type: 'error' })
    }
    return
  }
  if (!prepareDraftMessage(currentDraft, tasks.value)) {
    return
  }
    if (!settingsDialogStore.ensureApiKey() || !sendMessage(id)) {
    return
  }
  stopReadAloud()
  focusInput()
}

const stopGeneration = () => {
  const id = sessionId.value
  if (id === null) {
    return
  }
  stopReadAloud()
  if (streaming.value) {
    stopReply(id)
  } else {
    stopCompact(id)
  }
}

const continueAfterNetwork = () => {
  const id = sessionId.value
  const message = latestMessage.value
  if (
    id === null ||
    busy.value ||
    message?.role !== 'assistant' ||
    !canContinueReply(message)
  ) {
    return
  }
  stopReadAloud()
  continueReply(id, message.id)
  focusInput()
}

const onWrapperClick = (event: MouseEvent) => {
  if (event.target === event.currentTarget) {
    textareaRef.value?.focus({ preventScroll: true })
  }
}

const onTextInput = (event: Event) => {
  if (inputCollapsed.value) {
    inputCollapsed.value = false
  }
  setText((event.target as HTMLTextAreaElement).value)
}

const onTextareaFocus = () => {
  if (inputCollapsed.value) {
    inputCollapsed.value = false
  }
}

const onTextareaMousedown = (event: MouseEvent) => {
  if (inputCollapsed.value) {
    inputCollapsed.value = false
  }
  // 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。
  if (
    isMobile.value &&
    event.button === 0 &&
    document.activeElement !== event.currentTarget
  ) {
    event.preventDefault()
    ;(event.currentTarget as HTMLTextAreaElement).focus({ preventScroll: true })
  }
}

const onTextareaKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    send()
  }
}

const onTextareaPaste = (event: ClipboardEvent) => {
  const files = Array.from(event.clipboardData?.files ?? [])
  if (files.length > 0) {
    event.preventDefault()
    acceptFiles(files)
  }
}

const onVoiceClick = () => {
  if (voice.status !== 'idle' || (!chatStore.importingHistory && settingsDialogStore.ensureApiKey())) {
    void voice.toggle()
  }
}

const onPickFile = () => {
  if (settingsDialogStore.ensureApiKey()) {
    fileInputRef.value?.click()
  }
}

const onFileInputChange = (event: Event) => {
  const input = event.target as HTMLInputElement
  acceptFiles(Array.from(input.files ?? []))
  input.value = ''
}
</script>

<template>
  <div
    :class="clsx(styles.wrapper, sessionId === null ? styles.home : styles.session)"
    @click="onWrapperClick"
  >
    <DraftAttachments :items="attachments" :on-retry="retryFile" :on-remove="removeFile" />
    <div
      :class="
        clsx(
          styles.textareaWrapper,
          longInput && styles.textareaWrapperCollapsible,
          inputCollapsed && styles.textareaCollapsed,
        )
      "
    >
      <textarea
        ref="textareaRef"
        :class="clsx(styles.textarea, recording && isMobile && styles.textareaHidden)"
        :placeholder="t('chatInputPlaceholderChat')"
        :rows="2"
        :autofocus="!isMobile"
        :disabled="importingHistory"
        :value="text"
        @input="onTextInput"
        @mousedown="onTextareaMousedown"
        @keydown="onTextareaKeydown"
        @paste="onTextareaPaste"
        @focus="onTextareaFocus"
      />
      <Spectrum v-if="recording && isMobile" :get-analyser="voice.getAnalyser" />
      <div ref="mirrorRef" :class="styles.mirror" aria-hidden="true">{{ text + '\n' }}</div>
      <button
        v-if="longInput"
        type="button"
        :class="styles.collapseToggle"
        :aria-label="t(inputCollapsed ? 'expandInput' : 'collapseInput')"
        :aria-expanded="!inputCollapsed"
        @mousedown.prevent
        @click="toggleInputCollapsed"
      >
        <IconChevronDownOutline14 :class="clsx(styles.collapseIcon, !inputCollapsed && styles.collapseIconExpanded)" />
      </button>
    </div>
    <div v-if="recoverableNetwork" :class="styles.recoveryRow">
      <button type="button" :class="styles.recoveryButton" @click="continueAfterNetwork">
        <IconRefreshOutline16 />
        <span>{{ t('continueGenerating') }}</span>
      </button>
    </div>
    <div :class="styles.functionRow">
      <div ref="togglesRef" :class="styles.toggles">
        <Tooltip :content="t('deactivatedThinkTooltip')">
          <button
            type="button"
            :class="clsx(styles.toggle, thinking && styles.selected)"
            :aria-label="t('thinkingSwitch')"
            :aria-pressed="thinking"
            @mousedown.prevent
            @click="settingsStore.setThinking(!thinking)"
          >
            <span :class="styles.toggleIcon"><ToggleThinkIcon :active="thinking" /></span>
            <span :class="styles.toggleLabel">{{ t('thinkingSwitch') }}</span>
          </button>
        </Tooltip>
        <Tooltip :content="t('deactivatedSearchTooltip')">
          <button
            type="button"
            :class="clsx(styles.toggle, search && styles.selected)"
            :aria-label="t('search')"
            :aria-pressed="search"
            @mousedown.prevent
            @click="settingsStore.setSearch(!search)"
          >
            <span :class="styles.toggleIcon"><ToggleSearchIcon :active="search" /></span>
            <span :class="styles.toggleLabel">{{ t('search') }}</span>
          </button>
        </Tooltip>
      </div>
      <div :class="styles.right">
        <VoiceButton
          :status="voice.status"
          :disabled="!voice.available"
          :seconds="voice.seconds"
          :on-click="onVoiceClick"
        />
        <IconButton
          size="m"
          tone="primary"
          :icon="IconPaperclipOutline16"
          :tooltip="t('uploadFile')"
          :disabled="importingHistory"
          @click="onPickFile"
        />
        <input
          ref="fileInputRef"
          type="file"
          multiple
          hidden
          :accept="ACCEPT"
          @change="onFileInputChange"
        />
        <button
          v-if="busy && sessionId"
          type="button"
          :class="[styles.sendButton, waitingForReply && styles.thinkingButton]"
          :aria-label="compacting ? t('compactStop') : t('chatInputStopButtonTooltip')"
          @click="stopGeneration"
        >
          <span v-if="waitingForReply" :class="styles.thinkingSpinner" aria-hidden="true" />
          <IconStopFill16 v-else />
        </button>
        <button
          v-else
          type="button"
          :class="clsx(styles.sendButton, !canSend && styles.disabled)"
          :aria-label="t('send')"
          :aria-disabled="!canSend"
          @click="send"
        >
          <IconSendOutline16 />
        </button>
      </div>
    </div>
    <DragMask v-if="dragging" />
  </div>
</template>
