<script setup lang="ts">
/** 搜索：普通搜索为「已阅读 N 个网页」，边想边搜为「搜索到 N 个网页」，点击打开搜索结果 */
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import clsx from 'clsx'
import { useTranslate } from '@/i18n'
import { IconSearchOutline16, IconSearchWarningOutline16 } from '@/components/base/icons'
import { isDeepSearchKind, isImageSearchKind, type SearchStep } from '@/services/chat'
import type { AssistantMessage } from '@/services/chat'
import { useSearchPanelStore } from '@/stores/searchPanel'
import SiteThumbnails from '@/components/search/SiteThumbnails.vue'
import styles from './ReplyArea.module.css'

const props = defineProps<{
  step: SearchStep
  message: AssistantMessage
  streaming: boolean
  isLast: boolean
}>()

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

const t = useTranslate()
const searchPanelStore = useSearchPanelStore()
const { entry } = storeToRefs(searchPanelStore)
const active = computed(() => props.step.status === 'wip' && props.step.queries.length > 1)
const tick = useTicker(active, 2000)

const wip = computed(() => props.step.status === 'wip')
const count = computed(() => props.step.results.length)
const clickable = computed(() => !wip.value && count.value > 0)
const panelEntry = computed(() => `${props.message.id}-search-${props.step.key}`)
const failed = computed(() => props.step.status === 'failed')
const interrupted = computed(
  () => failed.value && !props.streaming && props.message.status === 'stopped'
)
/** 当前轮播到的搜索词；列表项 key 随 tick 变化，重挂载以重播淡入动画 */
const rotatingQueries = computed(() => {
  const queries = props.step.queries
  if (queries.length === 0) {
    return []
  }
  const current = tick.value
  return [{ key: current, text: queries[current % queries.length]! }]
})
const searchingText = computed(() =>
  t(isImageSearchKind(props.step.kind) ? 'imageSearching' : 'messageSearching')
)
const noResultText = computed(() =>
  t(isDeepSearchKind(props.step.kind) ? 'toolSearchNoResult' : 'messageSearchNoResult')
)
const summaryText = computed(() =>
  t(
    isDeepSearchKind(props.step.kind)
      ? count.value === 1
        ? 'toolSearch1Result'
        : 'toolSearchResults'
      : count.value === 1
        ? 'messageSearchResult'
        : 'messageSearchResults',
    { count: count.value }
  )
)

const onRowClick = () => {
  if (clickable.value) {
    searchPanelStore.toggleSearchPanel(panelEntry.value, props.step.results)
  }
}
</script>

<template>
  <div
    :class="
      clsx(
        styles.row,
        !isLast && styles.withLine,
        clickable && styles.clickable,
        entry === panelEntry && styles.active
      )
    "
    @click="onRowClick"
  >
    <span :class="styles.rowIcon">
      <IconSearchWarningOutline16 v-if="failed" />
      <IconSearchOutline16 v-else />
    </span>
    <template v-if="wip">
      <template v-if="step.queries.length > 0">
        <span :class="styles.prefix">{{ t('toolSearchIntro') }}</span>
        <template v-for="item in rotatingQueries" :key="item.key">
          <span :class="styles.query">{{ item.text }}</span>
        </template>
      </template>
      <span v-else>{{ searchingText }}</span>
    </template>
    <span v-else-if="interrupted">{{ t('searchStopped') }}</span>
    <span v-else-if="failed">{{ t('toolSearchFail') }}</span>
    <span v-else-if="count === 0">{{ noResultText }}</span>
    <template v-else>
      <span :class="styles.summary">{{ summaryText }}</span>
      <SiteThumbnails :sources="step.results" />
    </template>
  </div>
</template>
