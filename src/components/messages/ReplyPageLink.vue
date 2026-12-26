<script setup lang="ts">
import clsx from 'clsx'
import { IconRightUpOutline14 } from '@/components/base/icons'
import type { PageItem } from '@/services/chat'
import Tooltip from '@/components/base/Tooltip.vue'
import styles from './ReplyArea.module.css'

const props = withDefaults(defineProps<{ page: PageItem; failedTip?: string }>(), {
  failedTip: '',
})
</script>

<template>
  <span
    :class="
      clsx(
        styles.page,
        props.page.status === 'failed' || !props.page.url ? styles.pageFailed : styles.pageDone
      )
    "
  >
    <Tooltip v-if="props.page.status === 'failed'" :content="props.failedTip">
      <span :class="styles.pageText">{{ props.page.title }}</span>
    </Tooltip>
    <a v-else :class="styles.pageText" :href="props.page.url" target="_blank" rel="noreferrer">{{
      props.page.title
    }}</a>
    <span :class="styles.pageIcon">
      <IconRightUpOutline14 />
    </span>
  </span>
</template>
