<script setup lang="ts">
/** 边想边搜打开的网页：「浏览 N 个页面」+ 最多 5 个页面 */
import { computed } from 'vue'
import { useTranslate } from '@/i18n'
import {
  IconBrowseOutline16,
  IconBrowseWarningOutline16,
} from '@/components/base/icons'
import type { OpenStep, Source } from '@/services/chat'
import { useSearchPanelStore } from '@/stores/searchPanel'
import ReplyToolRow from './ReplyToolRow.vue'
import ReplyPageLink from './ReplyPageLink.vue'
import styles from './ReplyArea.module.css'

const props = defineProps<{
  step: OpenStep
  sources: Source[]
  isLast: boolean
}>()

const t = useTranslate()
const searchPanelStore = useSearchPanelStore()
const allFailed = computed(() => props.step.pages.every((page) => page.status === 'failed'))
const count = computed(() => props.step.pages.length)
const intro = computed(() =>
  t(count.value === 1 ? 'toolOpenOneIntro' : 'toolOpensIntro', { count: count.value })
)
const icon = computed(() => (allFailed.value ? IconBrowseWarningOutline16 : IconBrowseOutline16))

const viewAll = () => {
  const step = props.step
  const panelEntry = `open-${step.pages[0]?.id}`
  searchPanelStore.toggleSearchPanel(
    panelEntry,
    props.sources.filter((source) => step.pages.some((page) => page.url === source.url))
  )
}
</script>

<template>
  <ReplyToolRow :icon="icon" :is-last="isLast">
    <template v-if="allFailed">{{ t('toolOpenFail') }}</template>
    <template v-else>
      <span :class="styles.intro">{{ intro }}</span>
      <ReplyPageLink
        v-for="page in step.pages.slice(0, 5)"
        :key="page.id"
        :page="page"
        :failed-tip="t('toolOpenFailTooltip')"
      />
      <span v-if="count > 5" :class="styles.chip" @click="viewAll">{{ t('toolOpenViewAll') }}</span>
    </template>
  </ReplyToolRow>
</template>
