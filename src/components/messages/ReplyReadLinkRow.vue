<script setup lang="ts">
/** 阅读用户消息中的链接：视图只保留仍在读取的链接。 */
import clsx from 'clsx'
import { useTranslate } from '@/i18n'
import { IconLinkOutline16 } from '@/components/base/icons'
import type { ReadLinkStep } from '@/services/chat'
import ReplyToolRow from './ReplyToolRow.vue'
import ReplyPageLink from './ReplyPageLink.vue'
import styles from './ReplyArea.module.css'

defineProps<{ step: ReadLinkStep; isLast: boolean }>()

const t = useTranslate()
</script>

<template>
  <ReplyToolRow :icon="IconLinkOutline16" :is-last="isLast">
    <span :class="clsx(styles.intro, styles.shimmer)">{{ t('readingLink') }}</span>
    <ReplyPageLink v-for="link in step.links" :key="link.id" :page="link" />
  </ReplyToolRow>
</template>
