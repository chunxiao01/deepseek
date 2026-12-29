<script setup lang="ts">
/**
 * 思考与工具步骤的时间线：
 * 开启深度思考时带可折叠的标题（正在思考 / 正在搜索 / 正在浏览网页 / 已思考（用时 N 秒））；
 * 未开启时只有工具步骤（如普通搜索的「已阅读 N 个网页」）。
 */
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import clsx from 'clsx'
import { useTranslate } from '@/i18n'
import {
  IconChevronDownOutline14,
  IconChevronRightOutline14,
  IconThinkOutline16,
} from '@/components/base/icons'
import type { AssistantMessage } from '@/services/chat'
import {
  getAreaTitle,
  type ReplyView,
  type Step,
  type ThinkingStep,
} from '@/services/chat'
import Markdown from '@/components/markdown/Markdown.vue'
import ReplyContentItem from './ReplyContentItem.vue'
import ThinkingPreview from './ThinkingPreview.vue'
import ReplySearchRow from './ReplySearchRow.vue'
import ReplyOpenRow from './ReplyOpenRow.vue'
import ReplyFindRow from './ReplyFindRow.vue'
import ReplyReadLinkRow from './ReplyReadLinkRow.vue'
import styles from './ReplyArea.module.css'
import './thinking.markdown.css'

/** 进行中时每秒刷新，用于思考用时与搜索词轮播 */
const useTicker = (active: Ref<boolean>, interval: number) => {
  const tick = ref(0)
  let timer: ReturnType<typeof setInterval> | undefined
  const stop = () => {
    if (timer !== undefined) {
      clearInterval(timer)
      timer = undefined
    }
  }
  watch(
    active,
    (on) => {
      stop()
      if (on) {
        timer = setInterval(() => {
          tick.value += 1
        }, interval)
      }
    },
    { immediate: true }
  )
  onBeforeUnmount(stop)
  return tick
}

const props = defineProps<{
  message: AssistantMessage
  view: ReplyView
  streaming: boolean
  hasResponse: boolean
}>()

const t = useTranslate()
const open = ref(true)
const titleActive = computed(() => props.streaming && !props.hasResponse)
const tick = useTicker(titleActive, 1000)

// 未记录请求开关时，按是否有思考内容显示标题。
const thinking = computed(
  () => props.message.thinking ?? props.view.steps.some((step) => step.type === 'thinking')
)
const visible = computed(
  () => props.view.steps.length > 0 || Boolean(props.message.thinking && props.streaming)
)
const title = computed(() => {
  // 每秒 tick 触发重算，让 getAreaTitle 内的 Date.now() 更新时间。
  void tick.value
  if (!thinking.value) {
    return null
  }
  // getAreaTitle 内部使用非响应式 translate，调用 t 订阅语言切换。
  const fallback = t('messageThinking')
  return getAreaTitle(props.view, props.streaming, Date.now(), props.hasResponse) || fallback
})
const stopped = computed(() => !props.streaming && !props.hasResponse)

const toggleOpen = () => {
  open.value = !open.value
}

// 正文开始输出后，思考过程自动收起为用时摘要，点击标题仍可展开完整思考。
watch(
  () => props.hasResponse,
  (hasResponse) => {
    if (hasResponse) {
      open.value = false
    }
  },
  { immediate: true }
)

const stepKey = (step: Step, index: number) =>
  step.type === 'thinking' || step.type === 'text' || step.type === 'search'
    ? step.key
    : `${step.type}-${index}`

const isThinkingActive = (step: ThinkingStep) => {
  const lastBlock = step.blocks.at(-1)
  return props.streaming && lastBlock?.startedAt !== undefined && lastBlock.endedAt === undefined
}
const thinkingContent = (step: ThinkingStep) => step.blocks.map((block) => block.thinking).join('')
</script>

<template>
  <div v-if="visible" :class="styles.area">
    <div v-if="title" :class="styles.title" @click="toggleOpen">
      <span :class="clsx(styles.titleIcon, stopped && styles.stoppedIcon)">
        <IconThinkOutline16 />
      </span>
      <span :class="clsx(styles.titleText, titleActive && styles.shimmer)">{{ title }}</span>
      <IconChevronDownOutline14 v-if="open" />
      <IconChevronRightOutline14 v-else />
    </div>
    <div v-if="open || !title" :class="styles.steps">
      <template v-for="(step, index) in view.steps" :key="stepKey(step, index)">
        <ReplyContentItem
          v-if="step.type === 'thinking'"
          :is-last="index === view.steps.length - 1"
          :active="isThinkingActive(step)"
        >
          <ThinkingPreview
            v-if="!hasResponse"
            :content="thinkingContent(step)"
            :loading="isThinkingActive(step)"
            :cache-key="`${message.id}-${step.key}`"
            :follow="streaming && isThinkingActive(step)"
          />
          <Markdown
            v-else
            :content="thinkingContent(step)"
            :loading="isThinkingActive(step)"
            :cache-key="`${message.id}-${step.key}`"
            :disable-link="true"
          />
        </ReplyContentItem>
        <ReplyContentItem
          v-else-if="step.type === 'text'"
          :is-last="index === view.steps.length - 1"
          :active="false"
        >
          <Markdown
            :content="step.markdown"
            :loading="streaming && index === view.steps.length - 1"
            :cache-key="`${message.id}-${step.key}`"
            :disable-link="false"
            :sources="view.sources"
          />
        </ReplyContentItem>
        <ReplySearchRow
          v-else-if="step.type === 'search'"
          :step="step"
          :message="message"
          :streaming="streaming"
          :is-last="index === view.steps.length - 1"
        />
        <ReplyOpenRow
          v-else-if="step.type === 'open'"
          :step="step"
          :sources="view.sources"
          :is-last="index === view.steps.length - 1"
        />
        <ReplyFindRow
          v-else-if="step.type === 'find'"
          :step="step"
          :is-last="index === view.steps.length - 1"
        />
        <ReplyReadLinkRow
          v-else-if="step.type === 'read_link'"
          :step="step"
          :is-last="index === view.steps.length - 1"
        />
      </template>
    </div>
  </div>
</template>
