<script setup lang="ts">
/** 边想边搜的页内查找：「查找关键词」+ 关键词标签 */
import { computed } from 'vue'
import clsx from 'clsx'
import { useTranslate } from '@/i18n'
import {
  IconBrowseOutline16,
  IconBrowseWarningOutline16,
  IconCheckedOutline14,
  IconCloseFill14,
} from '@/components/base/icons'
import type { FindStep } from '@/services/chat'
import Tooltip from '@/components/base/Tooltip.vue'
import ReplyToolRow from './ReplyToolRow.vue'
import styles from './ReplyArea.module.css'

const props = defineProps<{ step: FindStep; isLast: boolean }>()

const t = useTranslate()
const allFailed = computed(() => props.step.patterns.every((item) => item.status === 'failed'))
const icon = computed(() => (allFailed.value ? IconBrowseWarningOutline16 : IconBrowseOutline16))
</script>

<template>
  <ReplyToolRow :icon="icon" :is-last="isLast">
    <template v-if="allFailed">{{ t('toolFindFail') }}</template>
    <template v-else>
      <span :class="styles.intro">{{ t('toolFindIntro') }}</span>
      <Tooltip
        v-for="item in step.patterns"
        :key="item.id"
        :content="item.status === 'failed' ? t('toolFindFailTooltip') : ''"
      >
        <span :class="clsx(styles.chip, item.status === 'failed' && styles.chipFailed)">
          <span v-if="item.status !== 'wip'" :class="styles.chipIcon">
            <IconCloseFill14 v-if="item.status === 'failed'" />
            <IconCheckedOutline14 v-else />
          </span>
          <span :class="styles.chipText">{{ item.pattern }}</span>
        </span>
      </Tooltip>
    </template>
  </ReplyToolRow>
</template>
