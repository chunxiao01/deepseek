<script setup lang="ts">
import clsx from 'clsx'
import { computed, useAttrs } from 'vue'
import type { Source } from '@/services/chat'
import { formatDate } from '@/utils/format'
import SiteLogo from './SiteLogo.vue'
import styles from './SourceCard.module.css'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ source: Source }>()
const attrs = useAttrs()

/** 显示为 YYYY/MM/DD；无法解析的日期原样显示 */
const formatPublishedAt = (value: string | null) => (value ? (formatDate(value, '/') ?? value) : '')

const date = computed(() => formatPublishedAt(props.source.publishedAt))
const cardClass = (extra: unknown) => clsx(styles.card, extra as string | undefined)
</script>

<template>
  <a :class="styles.anchor" :href="source.url" target="_blank" rel="noreferrer">
    <div :class="cardClass(attrs.class)">
      <div :class="styles.meta">
        <SiteLogo :url="source.siteIcon" :class-name="styles.siteIcon" />
        <span v-if="source.siteName" :class="styles.siteName">{{ source.siteName }}</span>
        <span v-if="source.siteName && date" :class="styles.divider" />
        <span v-if="date" :class="styles.date">{{ date }}</span>
      </div>
      <div :class="styles.title">{{ source.title }}</div>
      <div v-if="source.snippet" :class="styles.snippet">{{ source.snippet }}</div>
    </div>
  </a>
</template>
