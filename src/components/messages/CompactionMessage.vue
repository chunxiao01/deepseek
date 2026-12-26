<script setup lang="ts">
import { computed } from 'vue'
import { isTranslationKey, useTranslate } from '@/i18n'
import { formatTokenCount } from '@/services/chat'
import type { CompactError } from '@/services/chat'
import { formatDate } from '@/utils/format'
import Button from '@/components/base/Button.vue'
import { IconLoadingOutline16, IconWarningOutline16 } from '@/components/base/icons'
import Markdown from '@/components/markdown/Markdown.vue'
import CopyButton from './CopyButton.vue'
import styles from './CompactionMessage.module.css'

/**
 * 压缩摘要气泡：与助手消息同列展示，但不参与消息树和归档导出。
 * 生成中显示进度与停止按钮，失败时显示原因和重试。
 */
const props = defineProps<{
  status: 'done' | 'pending' | 'error'
  summary?: string
  createdAt?: number
  rounds?: number
  beforeTokens?: number
  afterTokens?: number
  error?: CompactError
  onRetry?: () => void
  onStop?: () => void
}>()

const t = useTranslate()
const date = computed(() => (props.createdAt ? formatDate(props.createdAt) : null))
const title = computed(() =>
  props.status === 'pending'
    ? t('compactRunning')
    : props.status === 'error'
      ? t('compactFailed')
      : t('compactDone')
)
const errorText = computed(() =>
  props.error && props.error.localMessage && isTranslationKey(props.error.localMessage.key)
    ? t(props.error.localMessage.key, props.error.localMessage.params)
    : (props.error?.message ?? '')
)
</script>

<template>
  <div :class="styles.message">
    <div :class="styles.card">
      <div :class="styles.header">
        <span :class="styles.badge">{{ t('compactLabel') }}</span>
        <span :class="styles.title">{{ title }}</span>
        <time v-if="date" :class="styles.time" :datetime="new Date(props.createdAt ?? 0).toISOString()">
          {{ date }}
        </time>
      </div>

      <template v-if="props.status === 'done'">
        <template v-if="props.summary">
          <div :class="styles.meta">
            {{
              t('compactSummaryMeta', {
                rounds: props.rounds ?? 0,
                before: formatTokenCount(props.beforeTokens ?? 0),
                after: formatTokenCount(props.afterTokens ?? 0),
              })
            }}
          </div>
          <Markdown
            :class="styles.summary"
            :content="props.summary"
            :loading="false"
            :cache-key="`compaction-${props.createdAt ?? 'done'}`"
            :disable-link="false"
          />
          <div :class="styles.actions">
            <CopyButton :text="props.summary" />
          </div>
        </template>
      </template>

      <div v-else-if="props.status === 'pending'" :class="styles.body">
        <span :class="styles.spinner"><IconLoadingOutline16 /></span>
        <span>{{ t('compactRunningDescription', { count: props.rounds ?? 0 }) }}</span>
        <Button
          v-if="props.onStop"
          variant="outlined"
          size="s"
          :class="styles.stop"
          @click="props.onStop"
        >
          {{ t('compactStop') }}
        </Button>
      </div>

      <template v-else>
        <div :class="styles.errorRow">
          <IconWarningOutline16 />
          <span>{{ errorText || t('compactFailed') }}</span>
        </div>
        <div v-if="props.onRetry && props.error?.retryable" :class="styles.actions">
          <Button variant="outlined" size="s" @click="props.onRetry">
            {{ t('retry') }}
          </Button>
        </div>
      </template>
    </div>
  </div>
</template>
