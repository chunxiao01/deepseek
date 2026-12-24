import { Fragment, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { defineVue, useCallback, useMemo, useRef, type ReactNode } from '../../lib/vue-compat.js'
import { useIsMobile } from '../../app/viewport.js'
import {
  buildMessageVersions,
  getVisibleMessages,
  type MessageVersions,
} from '../../services/chat/branches.js'
import { getActiveCompaction } from '../../services/chat/compact.js'
import {
  compactSession,
  selectMessageVersion,
  stopCompact,
  useChatStore,
} from '../../services/chat/store.js'
import type { Session } from '../../services/chat/types.js'
import { closeSearchPanel } from '../search/searchPanelState.js'
import { AssistantMessage } from './AssistantMessage.js'
import { CompactionMessage } from './CompactionMessage.js'
import { provideScrollToBottom } from './scrollContext.js'
import { UserMessage } from './UserMessage.js'
import type { Message } from '../../services/chat/types.js'
import styles from './MessageList.module.css'

/**
 * 会话共用可重试的附件上传失败入口，覆盖当前提问与历史消息中的附件。
 * 点击后按失败的回答重新补传附件并请求。
 */
const getUploadRetryId = (messages: Message[], streaming: boolean) => {
  const last = messages.at(-1)
  return !streaming &&
    last?.role === 'assistant' &&
    last.status === 'error' &&
    last.error?.kind === 'upload' &&
    last.error.retryable
    ? last.id
    : null
}

/** 距底部小于该值时视为在底部，流式内容增长时跟随 */
const STICKY_THRESHOLD = 40
const EMPTY_VERSIONS: MessageVersions = { ids: [], index: -1 }

export const MessageList = defineVue<{
  session: Session
  streaming: boolean
  footer: ReactNode
}>(['session', 'streaming', 'footer'], (props) => {
  const isMobile = useIsMobile()
  // React 可以把同一个 ref 在滚动层之间切换；Vue 在更新时先递归处理子节点，
  // 移回旧节点的 ref 会被随后清空。这里给两个滚动层各自持有 ref，再按断点取当前节点。
  const outerScrollRef = useRef<HTMLDivElement>(null)
  const innerScrollRef = useRef<HTMLDivElement>(null)
  const scrollRef: { readonly current: HTMLDivElement | null } = {
    get current() {
      return isMobile.value ? innerScrollRef.current : outerScrollRef.current
    },
  }
  const contentRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef(true)
  const scrollTopRef = useRef(0)
  const restoreScrollRef = useRef<{ messageId: string; top: number } | null>(null)
  const messages = useMemo(() => getVisibleMessages(props.session), [props.session])
  const compactTask = useChatStore((state) => state.compacting[props.session.id])
  const compactError = useChatStore((state) => state.compactErrors[props.session.id])
  const compaction = useMemo(
    () => getActiveCompaction(props.session.compaction, messages.value),
    [props.session.compaction, messages]
  )
  const busy = useMemo(() => props.streaming || Boolean(compactTask.value), [
    props.streaming,
    compactTask,
  ])
  const previousVersions = shallowRef(buildMessageVersions(props.session, new Map()))
  const versions = useMemo(
    () => buildMessageVersions(props.session, previousVersions.value),
    [props.session, previousVersions]
  )
  watch(
    versions,
    (next) => {
      if (next !== previousVersions.value) {
        previousVersions.value = next
      }
    },
    { immediate: true, flush: 'sync' }
  )
  const lastMessageId = useMemo(() => messages.value.at(-1)?.id, [messages])
  const sessionId = useMemo(() => props.session.id, [props.session])
  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current
    if (el && stickyRef.current) {
      el.scrollTop = el.scrollHeight
      scrollTopRef.current = el.scrollTop
    }
  }, [])
  provideScrollToBottom(scrollToBottom)

  // 内容、键盘和输入框高度变化时，继续遵循当前跟随状态。
  let disconnectObserver: (() => void) | undefined
  const observeResize = () => {
    disconnectObserver?.()
    disconnectObserver = undefined
    const content = contentRef.current
    const scroll = scrollRef.current
    if (!content || !scroll) {
      return
    }
    const observer = new ResizeObserver(scrollToBottom)
    observer.observe(content)
    observer.observe(scroll)
    disconnectObserver = () => observer.disconnect()
  }
  onMounted(observeResize)
  watch(isMobile, observeResize, { flush: 'post' })

  // 切换版本后将选择器留在原位置，避免回答长短变化导致操作区跳出视口。
  const restoreScroll = () => {
    const anchor = restoreScrollRef.current
    const scroll = scrollRef.current
    if (anchor && scroll) {
      const switcher = scroll.querySelector<HTMLElement>(
        `[data-message-version="${CSS.escape(anchor.messageId)}"]`
      )
      if (switcher) {
        scroll.scrollTop += switcher.getBoundingClientRect().top - anchor.top
      }
      restoreScrollRef.current = null
      return
    }
    stickyRef.current = true
    scrollToBottom()
  }
  onMounted(restoreScroll)
  watch([sessionId, lastMessageId], restoreScroll, { flush: 'post' })

  const selectVersion = useCallback(
    (messageId: string, anchorTop: number) => {
      if (busy.value) {
        return
      }
      restoreScrollRef.current = { messageId, top: anchorTop }
      stickyRef.current = false
      closeSearchPanel()
      selectMessageVersion(props.session.id, messageId)
    },
    [props.session.id, busy]
  )

  // 跨移动端断点时切换滚动层，并保持输入框及当前阅读位置。
  let removeScrollListener: (() => void) | undefined
  const attachScrollListener = () => {
    removeScrollListener?.()
    removeScrollListener = undefined
    const el = scrollRef.current
    if (!el) {
      return
    }
    if (stickyRef.current) {
      scrollToBottom()
    } else {
      el.scrollTop = scrollTopRef.current
    }
    const onScroll = () => {
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < STICKY_THRESHOLD
      // 仅在用户向上滚动时停止跟随底部，布局或内容增高时保持跟随状态。
      if (nearBottom) {
        stickyRef.current = true
      } else if (el.scrollTop < scrollTopRef.current) {
        stickyRef.current = false
      }
      scrollTopRef.current = el.scrollTop
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    removeScrollListener = () => el.removeEventListener('scroll', onScroll)
  }
  onMounted(attachScrollListener)
  watch(isMobile, attachScrollListener, { flush: 'post' })

  const closePanel = () => closeSearchPanel()
  onMounted(closePanel)
  watch([sessionId, lastMessageId], closePanel, { flush: 'post' })

  onBeforeUnmount(() => {
    disconnectObserver?.()
    removeScrollListener?.()
  })

  /** 压缩气泡挂在摘要边界之后；进行中和失败优先于已有摘要显示。 */
  const renderCompaction = (messageId: string) => {
    const task = compactTask.value
    if (task?.upToId === messageId) {
      return (
        <CompactionMessage
          status="pending"
          rounds={task.rounds}
          onStop={() => stopCompact(props.session.id)}
        />
      )
    }
    const error = compactError.value
    if (error?.upToId === messageId) {
      return (
        <CompactionMessage
          status="error"
          rounds={error.rounds}
          error={error}
          onRetry={() => void compactSession(props.session.id)}
        />
      )
    }
    const activeCompaction = compaction.value
    if (activeCompaction?.upToId === messageId) {
      return (
        <CompactionMessage
          status="done"
          summary={activeCompaction.summary}
          createdAt={activeCompaction.createdAt}
          rounds={activeCompaction.rounds}
          beforeTokens={activeCompaction.beforeTokens}
          afterTokens={activeCompaction.afterTokens}
        />
      )
    }
    return null
  }

  return () => {
    const visibleMessages = messages.value
    const lastIndex = visibleMessages.length - 1
    const uploadRetryId = getUploadRetryId(visibleMessages, busy.value)
    const hasMessage = (messageId: string | undefined) =>
      messageId !== undefined && visibleMessages.some((message) => message.id === messageId)
    const task = compactTask.value
    const error = compactError.value
    const orphanTask = task && !hasMessage(task.upToId) ? task : undefined
    const orphanError = error && !hasMessage(error.upToId) ? error : undefined

    return (
      <div ref={outerScrollRef} class={styles.container}>
        <div ref={innerScrollRef} class={styles.scroll}>
          <div ref={contentRef} class={styles.column}>
            {visibleMessages.map((message, index) => (
              <Fragment key={message.id}>
                {message.role === 'user' ? (
                  <UserMessage
                    sessionId={props.session.id}
                    message={message}
                    retryUploadId={uploadRetryId}
                    isFirst={index === 0}
                    isLast={index === lastIndex || index === lastIndex - 1}
                    busy={busy.value}
                    versions={versions.value.get(message.id) ?? EMPTY_VERSIONS}
                    onSelectVersion={selectVersion}
                  />
                ) : (
                  <AssistantMessage
                    sessionId={props.session.id}
                    message={message}
                    isLast={index === lastIndex}
                    streaming={props.streaming && index === lastIndex}
                    busy={busy.value}
                    versions={versions.value.get(message.id) ?? EMPTY_VERSIONS}
                    onSelectVersion={selectVersion}
                  />
                )}
                {renderCompaction(message.id)}
              </Fragment>
            ))}
            {orphanTask ? (
              <CompactionMessage
                status="pending"
                rounds={orphanTask.rounds}
                onStop={() => stopCompact(props.session.id)}
              />
            ) : null}
            {orphanError ? (
              <CompactionMessage
                status="error"
                rounds={orphanError.rounds}
                error={orphanError}
                onRetry={() => void compactSession(props.session.id)}
              />
            ) : null}
          </div>
        </div>
        {props.footer}
      </div>
    )
  }
})
