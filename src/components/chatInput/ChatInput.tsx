import clsx from 'clsx'
import { computed } from 'vue'
import {
  defineVue,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from '../../lib/vue-compat.js'
import {
  IconGlobeLanguageOutline14,
  IconPaperclipOutline16,
  IconSendOutline16,
  IconStopFill16,
  IconThinkOutline14,
} from '../base/icons.js'
import { setSearch, setThinking, useSettings } from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import {
  compactSession,
  sendMessage,
  stopCompact,
  stopReply,
  useChatStore,
} from '../../services/chat/store.js'
import {
  addDraftFiles,
  clearDraft,
  EMPTY_DRAFT,
  getDraft,
  prepareDraftMessage,
  removeDraftAttachment,
  retryDraftAttachment,
  setDraftText,
  useDrafts,
} from '../../services/chat/drafts.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { IconButton } from '../base/IconButton.js'
import { Tooltip } from '../base/Tooltip.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { DragMask, useFileDrop } from './DragMask.js'
import { showToast } from '../base/toastState.js'
import { ACCEPT, useUploads } from '../../services/attachments.js'
import { DraftAttachments } from './DraftAttachments.js'
import { useVoiceInput } from './useVoiceInput.js'
import { VoiceButton } from './VoiceButton.js'
import { Spectrum } from './Spectrum.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './ChatInput.module.css'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
export const ChatInput = defineVue<{ sessionId: string | null }>(
  ['sessionId'],
  (props) => () => (
    // 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
    <Input key={props.sessionId === null ? 'new' : `session:${props.sessionId}`} sessionId={props.sessionId} />
  )
)

const Input = defineVue<{ sessionId: string | null }>(['sessionId'], (props) => {
  const t = useTranslate()
  const sessionId = computed(() => props.sessionId)
  const draft = useDrafts((state) => state.drafts.get(sessionId.value) ?? EMPTY_DRAFT)
  const text = computed(() => draft.value.text)
  const attachments = computed(() => draft.value.attachments)
  const setText = (value: string) => setDraftText(sessionId.value, value)
  const draftReady = useUploads(
    (state) => prepareDraftMessage(draft.value, state.tasks) !== null
  )
  const streaming = useChatStore(
    (state) => sessionId.value !== null && Object.hasOwn(state.streaming, sessionId.value)
  )
  const compacting = useChatStore(
    (state) => sessionId.value !== null && Object.hasOwn(state.compacting, sessionId.value)
  )
  const busy = computed(() => streaming.value || compacting.value)
  const thinking = useSettings((state) => state.thinking)
  const importingHistory = useChatStore((state) => state.importingHistory)
  const isMobile = useIsMobile()
  const search = useSettings((state) => state.search)
  const locale = useSettings((state) => state.locale)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const togglesRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const toggles = togglesRef.current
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
    return () => observer.disconnect()
  }, [togglesRef, locale])

  const acceptFiles = (files: File[]) => {
    if (files.length === 0 || useChatStore.getState().importingHistory || !ensureApiKey()) {
      return
    }
    const error = addDraftFiles(sessionId.value, files, useSettings.getState().apiKey ?? '')
    if (error) {
      showToast(error)
    }
  }
  const retryFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory && ensureApiKey()) {
        retryDraftAttachment(sessionId.value, id, useSettings.getState().apiKey ?? '')
      }
    },
    [sessionId]
  )
  const removeFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory) {
        removeDraftAttachment(sessionId.value, id)
      }
    },
    [sessionId]
  )
  const dragging = useFileDrop(acceptFiles)

  /** 转写结果插入到光标处，并把光标移到插入内容之后 */
  const voice = useVoiceInput((transcript) => {
    const textarea = textareaRef.current
    const current = getDraft(sessionId.value).text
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
  useEffect(
    () =>
      useChatStore.subscribe((state, previous) => {
        if (state.importingHistory && !previous.importingHistory) {
          cancelVoice()
        }
      }),
    [cancelVoice]
  )

  // 移动端录音时用频谱替代输入框内容
  const recording = computed(() => voice.status === 'recording')

  // 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
  const canSend = computed(
    () => !importingHistory.value && !busy.value && voice.status === 'idle' && draftReady.value
  )

  const focusInput = () => {
    if (isMobile.value) {
      textareaRef.current?.blur()
    } else {
      textareaRef.current?.focus()
    }
  }

  const send = () => {
    const id = sessionId.value
    if (useChatStore.getState().importingHistory || voice.status !== 'idle' || busy.value) {
      return
    }
    // 文本与上传完成态由提交动作读取最新快照，不使用上一次渲染的草稿。
    const currentDraft = getDraft(id)
    // /compact 在发送请求前拦截：不追加消息，直接压缩当前分支的上下文。
    if (currentDraft.text.trim() === '/compact') {
      if (currentDraft.attachments.length > 0) {
        showToast({ key: 'compactAttachments', type: 'error' })
        return
      }
      if (id === null) {
        showToast({ key: 'compactNoSession', type: 'error' })
        return
      }
      if (!ensureApiKey()) {
        return
      }
      const result = compactSession(id)
      if (result === 'started') {
        clearDraft(id)
        stopReadAloud()
        focusInput()
      } else if (result === 'empty') {
        showToast({ key: 'compactNothing', type: 'error' })
      } else if (result === 'busy') {
        showToast({ key: 'compactBusy', type: 'error' })
      }
      return
    }
    if (!prepareDraftMessage(currentDraft, useUploads.getState().tasks)) {
      return
    }
    if (!ensureApiKey() || !sendMessage(id)) {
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

  return () => (
    <div
      class={clsx(styles.wrapper, sessionId.value === null ? styles.home : styles.session)}
      onClick={(event: MouseEvent) => {
        if (event.target === event.currentTarget) {
          textareaRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      <DraftAttachments items={attachments.value} onRetry={retryFile} onRemove={removeFile} />
      <div class={styles.textareaWrapper}>
        <textarea
          ref={textareaRef}
          class={clsx(
            styles.textarea,
            recording.value && isMobile.value && styles.textareaHidden
          )}
          placeholder={t('chatInputPlaceholderChat')}
          rows={2}
          // 移动端不自动聚焦，避免一打开就弹出键盘
          autofocus={!isMobile.value}
          disabled={importingHistory.value}
          value={text.value}
          onInput={(event: Event) => setText((event.target as HTMLTextAreaElement).value)}
          onMousedown={(event: MouseEvent) => {
            // 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。
            if (
              isMobile.value &&
              event.button === 0 &&
              document.activeElement !== event.currentTarget
            ) {
              event.preventDefault()
              ;(event.currentTarget as HTMLTextAreaElement).focus({ preventScroll: true })
            }
          }}
          onKeydown={(event: KeyboardEvent) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
              event.preventDefault()
              send()
            }
          }}
          onPaste={(event: ClipboardEvent) => {
            const files = Array.from(event.clipboardData?.files ?? [])
            if (files.length > 0) {
              event.preventDefault()
              acceptFiles(files)
            }
          }}
        />
        {recording.value && isMobile.value ? <Spectrum getAnalyser={voice.getAnalyser} /> : null}
        <div class={styles.mirror} aria-hidden>
          {`${text.value}\n`}
        </div>
      </div>
      <div class={styles.functionRow}>
        {/* 深度思考 / 智能搜索开关，tooltip 在按钮上方 */}
        <div ref={togglesRef} class={styles.toggles}>
          <Tooltip content={t('deactivatedThinkTooltip')}>
            <button
              type="button"
              class={clsx(styles.toggle, thinking.value && styles.selected)}
              aria-label={t('thinkingSwitch')}
              aria-pressed={thinking.value}
              onClick={() => setThinking(!thinking.value)}
            >
              <IconThinkOutline14 />
              <span class={styles.toggleLabel}>{t('thinkingSwitch')}</span>
            </button>
          </Tooltip>
          <Tooltip content={t('deactivatedSearchTooltip')}>
            <button
              type="button"
              class={clsx(styles.toggle, search.value && styles.selected)}
              aria-label={t('search')}
              aria-pressed={search.value}
              onClick={() => setSearch(!search.value)}
            >
              <IconGlobeLanguageOutline14 />
              <span class={styles.toggleLabel}>{t('search')}</span>
            </button>
          </Tooltip>
        </div>
        <div class={styles.right}>
          <VoiceButton
            status={voice.status}
            disabled={!voice.available}
            seconds={voice.seconds}
            onClick={() => {
              if (
                voice.status !== 'idle' ||
                (!useChatStore.getState().importingHistory && ensureApiKey())
              ) {
                void voice.toggle()
              }
            }}
          />
          <IconButton
            size="m"
            tone="primary"
            icon={<IconPaperclipOutline16 />}
            tooltip={t('uploadFile')}
            disabled={importingHistory.value}
            onClick={() => ensureApiKey() && fileInputRef.current?.click()}
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={ACCEPT}
            onChange={(event: Event) => {
              const input = event.target as HTMLInputElement
              acceptFiles(Array.from(input.files ?? []))
              input.value = ''
            }}
          />
          {busy.value && sessionId.value ? (
            <button
              type="button"
              class={styles.sendButton}
              aria-label={compacting.value ? t('compactStop') : t('chatInputStopButtonTooltip')}
              onClick={stopGeneration}
            >
              <IconStopFill16 />
            </button>
          ) : (
            <button
              type="button"
              class={clsx(styles.sendButton, !canSend.value && styles.disabled)}
              aria-label={t('send')}
              aria-disabled={!canSend.value}
              onClick={send}
            >
              <IconSendOutline16 />
            </button>
          )}
        </div>
      </div>
      {dragging.value ? <DragMask /> : null}
    </div>
  )
})
