<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, type ComponentPublicInstance } from 'vue'
import { storeToRefs } from 'pinia'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { useIsMobile } from '@/composables/useViewport'
import { buildMessageVersions, getVisibleMessages, type MessageVersions } from '@/services/chat'
import { getActiveCompaction } from '@/services/chat'
import { compactSession, selectMessageVersion, stopCompact } from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import type { Message, Session } from '@/services/chat'
import { useSearchPanelStore } from '@/stores/searchPanel'
import { provideScrollToBottom } from '@/composables/useScrollToBottom'
import { useTranslate } from '@/i18n'
import { IconChevronDownOutline14 } from '@/components/base/icons'
import OverlayScrollbar from '@/components/base/OverlayScrollbar.vue'
import CompactionMessage from './CompactionMessage.vue'
import MessageRow from './MessageRow.vue'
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
/** 短对话保留原 DOM；消息数达到阈值后才启用窗口化渲染。 */
const VIRTUALIZE_THRESHOLD = 40

const props = defineProps<{
  session: Session
  streaming: boolean
}>()

const isMobile = useIsMobile()
const t = useTranslate()
// Vue 在更新时先递归处理子节点，移回旧节点的 ref 会被随后清空。这里给两个滚动层各自持有 ref，再按断点取当前节点。
const outerScrollRef = ref<HTMLDivElement | null>(null)
const innerScrollRef = ref<HTMLDivElement | null>(null)
const scrollRef: { readonly current: HTMLDivElement | null } = {
  get current() {
    return isMobile.value ? innerScrollRef.value : outerScrollRef.value
  },
}
const contentRef = ref<HTMLDivElement | null>(null)
const getScrollTarget = () => scrollRef.current
const stickyRef = ref(true)
const scrollingToBottom = ref(false)
let scrollToBottomFrame = 0
const scrollTopRef = ref(0)
const restoreScrollRef = ref<{ messageId: string; top: number } | null>(null)
const messages = computed(() => getVisibleMessages(props.session))
const chatStore = useChatStore()
const searchPanelStore = useSearchPanelStore()
const { compacting, compactErrors } = storeToRefs(chatStore)
const compactTask = computed(() => compacting.value[props.session.id])
const compactError = computed(() => compactErrors.value[props.session.id])
const compaction = computed(() => getActiveCompaction(props.session.compaction, messages.value))
const busy = computed(() => props.streaming || Boolean(compactTask.value))
const previousVersions = shallowRef(buildMessageVersions(props.session, new Map()))
const versions = computed(() => buildMessageVersions(props.session, previousVersions.value))
watch(
  versions,
  (next) => {
    if (next !== previousVersions.value) {
      previousVersions.value = next
    }
  },
  { immediate: true, flush: 'sync' }
)
const lastMessageId = computed(() => messages.value.at(-1)?.id)
const sessionId = computed(() => props.session.id)
const lastIndex = computed(() => messages.value.length - 1)
const uploadRetryId = computed(() => getUploadRetryId(messages.value, busy.value))
const hasMessage = (messageId: string | undefined) =>
  messageId !== undefined && messages.value.some((message) => message.id === messageId)
const orphanTask = computed(() => {
  const task = compactTask.value
  return task && !hasMessage(task.upToId) ? task : undefined
})
const orphanError = computed(() => {
  const error = compactError.value
  return error && !hasMessage(error.upToId) ? error : undefined
})
const shouldVirtualize = computed(
  () =>
    messages.value.length >= VIRTUALIZE_THRESHOLD &&
    orphanTask.value === undefined &&
    orphanError.value === undefined,
)
const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>(
  computed(() => ({
    count: shouldVirtualize.value ? messages.value.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 160,
    overscan: 4,
    enabled: shouldVirtualize.value,
    // 消息在底部增长/追加时保持贴底；长列表采用 end 锚点避免测量变化造成跳动。
    anchorTo: 'end',
    followOnAppend: true,
    scrollEndThreshold: STICKY_THRESHOLD,
    getItemKey: (index) => messages.value[index]?.id ?? index,
  })),
)
const virtualRows = computed(() =>
  virtualizer.value.getVirtualItems().flatMap((item) => {
    const message = messages.value[item.index]
    return message ? [{ key: String(item.key), index: item.index, start: item.start, message }] : []
  }),
)
const virtualTotalSize = computed(() => virtualizer.value.getTotalSize())
const measureVirtualRow = (element: Element | ComponentPublicInstance | null) => {
  if (element instanceof Element) {
    virtualizer.value.measureElement(element as HTMLDivElement)
  }
}

const showScrollToBottom = computed(() => !stickyRef.value && !scrollingToBottom.value)

const scrollToBottom = () => {
  const el = scrollRef.current
  if (el && stickyRef.value && !scrollingToBottom.value) {
    el.scrollTop = el.scrollHeight
    scrollTopRef.value = el.scrollTop
  }
}

const stopScrollToBottomAnimation = () => {
  if (scrollToBottomFrame) {
    cancelAnimationFrame(scrollToBottomFrame)
    scrollToBottomFrame = 0
  }
  scrollingToBottom.value = false
}

/**
 * 用浏览器原生平滑滚动从当前阅读位置追到底部：滚动在合成线程上执行，
 * 不会因流式 Markdown 频繁重绘而掉帧。滚动期间若内容继续增长，会继续追到最新底部。
 */
const scrollToBottomSmooth = () => {
  const el = scrollRef.current
  if (!el) {
    return
  }
  stopScrollToBottomAnimation()
  const initialTarget = Math.max(0, el.scrollHeight - el.clientHeight)
  if (
    initialTarget - el.scrollTop <= 1 ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    el.scrollTop = initialTarget
    scrollTopRef.value = el.scrollTop
    stickyRef.value = true
    return
  }
  scrollingToBottom.value = true
  el.scrollTo({ top: initialTarget, behavior: 'smooth' })
  let lastTop = el.scrollTop
  let lastMoveAt = performance.now()
  const tick = (now: number) => {
    const current = scrollRef.current
    if (!current || !scrollingToBottom.value) {
      scrollToBottomFrame = 0
      return
    }
    const target = Math.max(0, current.scrollHeight - current.clientHeight)
    if (target - current.scrollTop <= 1) {
      finishScrollToBottom(current)
      return
    }
    if (Math.abs(current.scrollTop - lastTop) >= 0.5) {
      lastTop = current.scrollTop
      lastMoveAt = now
    } else if (now - lastMoveAt >= 80) {
      // 原生滚动到达的是旧底部；流式内容又增长了，则沿着新目标继续平滑滚动。
      lastMoveAt = now
      current.scrollTo({ top: target, behavior: 'smooth' })
    }
    scrollToBottomFrame = requestAnimationFrame(tick)
  }
  scrollToBottomFrame = requestAnimationFrame(tick)
}

const finishScrollToBottom = (el: HTMLDivElement) => {
  if (scrollToBottomFrame) {
    cancelAnimationFrame(scrollToBottomFrame)
    scrollToBottomFrame = 0
  }
  scrollingToBottom.value = false
  stickyRef.value = true
  el.scrollTop = el.scrollHeight
  scrollTopRef.value = el.scrollTop
}
provideScrollToBottom(scrollToBottom)
watch(
  shouldVirtualize,
  () => {
    if (stickyRef.value) {
      scrollToBottom()
    }
  },
  { flush: 'post' },
)

// 内容、键盘和输入框高度变化时，继续遵循当前跟随状态。
let disconnectObserver: (() => void) | undefined
const observeResize = () => {
  disconnectObserver?.()
  disconnectObserver = undefined
  const content = contentRef.value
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
  stopScrollToBottomAnimation()
  const anchor = restoreScrollRef.value
  const scroll = scrollRef.current
  if (anchor && scroll) {
    const switcher = scroll.querySelector<HTMLElement>(
      `[data-message-version="${CSS.escape(anchor.messageId)}"]`
    )
    if (switcher) {
      scroll.scrollTop += switcher.getBoundingClientRect().top - anchor.top
    }
    restoreScrollRef.value = null
    return
  }
  stickyRef.value = true
  scrollToBottom()
}
onMounted(restoreScroll)
watch([sessionId, lastMessageId], restoreScroll, { flush: 'post' })

const selectVersion = (messageId: string, anchorTop: number) => {
  if (busy.value) {
    return
  }
  restoreScrollRef.value = { messageId, top: anchorTop }
  stickyRef.value = false
  searchPanelStore.closeSearchPanel()
  selectMessageVersion(props.session.id, messageId)
}

// 跨移动端断点时切换滚动层，并保持输入框及当前阅读位置。
let removeScrollListener: (() => void) | undefined
const attachScrollListener = () => {
  stopScrollToBottomAnimation()
  removeScrollListener?.()
  removeScrollListener = undefined
  const el = scrollRef.current
  if (!el) {
    return
  }
  if (stickyRef.value) {
    scrollToBottom()
  } else {
    el.scrollTop = scrollTopRef.value
  }
  const onScroll = () => {
    if (scrollingToBottom.value) {
      scrollTopRef.value = el.scrollTop
      return
    }
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < STICKY_THRESHOLD
    // 仅在用户向上滚动时停止跟随底部，布局或内容增高时保持跟随状态。
    if (nearBottom) {
      stickyRef.value = true
    } else if (el.scrollTop < scrollTopRef.value) {
      stickyRef.value = false
    }
    scrollTopRef.value = el.scrollTop
  }
  const onScrollIntent = () => {
    if (scrollingToBottom.value) {
      stopScrollToBottomAnimation()
    }
  }
  el.addEventListener('scroll', onScroll, { passive: true })
  el.addEventListener('wheel', onScrollIntent, { passive: true })
  el.addEventListener('touchstart', onScrollIntent, { passive: true })
  el.addEventListener('pointerdown', onScrollIntent)
  removeScrollListener = () => {
    el.removeEventListener('scroll', onScroll)
    el.removeEventListener('wheel', onScrollIntent)
    el.removeEventListener('touchstart', onScrollIntent)
    el.removeEventListener('pointerdown', onScrollIntent)
  }
}
onMounted(attachScrollListener)
watch(isMobile, attachScrollListener, { flush: 'post' })

const closePanel = () => searchPanelStore.closeSearchPanel()
onMounted(closePanel)
watch([sessionId, lastMessageId], closePanel, { flush: 'post' })

onBeforeUnmount(() => {
  stopScrollToBottomAnimation()
  disconnectObserver?.()
  removeScrollListener?.()
})

const stopPending = () => stopCompact(props.session.id)
const retryCompact = () => {
  void compactSession(props.session.id)
}
</script>

<template>
  <div :class="styles.shell">
    <div :class="styles.scrollArea">
      <div ref="outerScrollRef" :class="styles.container">
        <div ref="innerScrollRef" :class="styles.scroll">
      <div
        ref="contentRef"
        :class="shouldVirtualize ? [styles.column, styles.virtualColumn] : styles.column"
        :style="shouldVirtualize ? { height: `${virtualTotalSize}px` } : undefined"
      >
        <template v-if="shouldVirtualize">
          <div
            v-for="row in virtualRows"
            :key="row.key"
            :data-index="row.index"
            :data-message-row="row.message.id"
            :ref="measureVirtualRow"
            :class="styles.virtualRow"
            :style="{ transform: `translateY(${row.start}px)` }"
          >
            <MessageRow
              :session-id="session.id"
              :message="row.message"
              :index="row.index"
              :last-index="lastIndex"
              :busy="busy"
              :streaming="streaming"
              :upload-retry-id="uploadRetryId"
              :versions="versions.get(row.message.id) ?? EMPTY_VERSIONS"
              :on-select-version="selectVersion"
              :compact-task="compactTask"
              :compact-error="compactError"
              :compaction="compaction"
              :on-stop-compact="stopPending"
              :on-retry-compact="retryCompact"
            />
          </div>
        </template>
        <template v-else>
          <MessageRow
            v-for="(message, index) in messages"
            :key="message.id"
            :session-id="session.id"
            :message="message"
            :index="index"
            :last-index="lastIndex"
            :busy="busy"
            :streaming="streaming"
            :upload-retry-id="uploadRetryId"
            :versions="versions.get(message.id) ?? EMPTY_VERSIONS"
            :on-select-version="selectVersion"
            :compact-task="compactTask"
            :compact-error="compactError"
            :compaction="compaction"
            :on-stop-compact="stopPending"
            :on-retry-compact="retryCompact"
          />
          <CompactionMessage
            v-if="orphanTask"
            status="pending"
            :rounds="orphanTask.rounds"
            :on-stop="stopPending"
          />
          <CompactionMessage
            v-if="orphanError"
            status="error"
            :rounds="orphanError.rounds"
            :error="orphanError"
            :on-retry="retryCompact"
          />
        </template>
          </div>
        </div>
      </div>
      <OverlayScrollbar :target="getScrollTarget" axis="y" />
      <Transition
        :enter-active-class="styles.toBottomEnterActive"
        :leave-active-class="styles.toBottomLeaveActive"
        :enter-from-class="styles.toBottomEnterFrom"
        :leave-to-class="styles.toBottomLeaveTo"
      >
        <button
          v-if="showScrollToBottom"
          type="button"
          :class="[styles.toBottom, streaming && styles.toBottomThinking]"
          :aria-label="t('scrollToBottom')"
          @click="scrollToBottomSmooth"
        >
          <IconChevronDownOutline14 />
        </button>
      </Transition>
    </div>
    <slot name="footer" />
  </div>
</template>
