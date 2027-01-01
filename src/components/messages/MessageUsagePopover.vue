<script setup lang="ts">
import { computed, ref } from 'vue'
import { useTranslate } from '@/i18n'
import IconButton from '@/components/base/IconButton.vue'
import {
  IconUsageOutline16,
} from '@/components/base/icons'
import {
  estimateMessageUsageCost,
  getConversationStats,
  getVisibleMessages,
  messageUsageRecords,
  usagePriceTableForModel,
} from '@/services/chat'
import type { AssistantMessage } from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import { useSettingsStore } from '@/stores/settings'
import { useDismiss } from '@/composables/useAnchoredPosition'
import { useBackHandler } from '@/composables/useBackHandler'
import styles from './MessageUsagePopover.module.css'

const props = defineProps<{ message: AssistantMessage }>()
const t = useTranslate()
const settings = useSettingsStore()
const chat = useChatStore()
const open = ref(false)
const anchorRef = ref<HTMLElement | null>(null)
const sheetRef = ref<HTMLElement | null>(null)
const cost = computed(() => estimateMessageUsageCost(props.message))
const priceTable = computed(() => usagePriceTableForModel(props.message.model))
const close = () => {
  open.value = false
}
useDismiss(
  open,
  [anchorRef, sheetRef],
  close
)
useBackHandler(() => {
  if (!open.value) {
    return false
  }
  close()
  return true
}, 1000)

const formatCount = (value: number) => value.toLocaleString('en-US')
const formatMoney = (value: number) =>
  value
    .toFixed(8)
    .replace(/0+$/, '')
    .replace(/\.$/, '') || '0'

const parts = computed(() => {
  const current = cost.value
  if (!current) {
    return []
  }
  const prices = priceTable.value?.[current.latestTier]
  return [
    {
      key: 'hit',
      label: t('usageInputCacheHit'),
      tokens: current.totals.cacheHitInput,
      amount: current.costs.cacheHitInput,
      price: prices?.cacheHitInput ?? 0,
    },
    {
      key: 'miss',
      label: t('usageInputCacheMiss'),
      tokens: current.totals.cacheMissInput,
      amount: current.costs.cacheMissInput,
      price: prices?.cacheMissInput ?? 0,
    },
    {
      key: 'output',
      label: t('usageOutput'),
      tokens: current.totals.output,
      amount: current.costs.output,
      price: prices?.output ?? 0,
    },
  ]
})

const tierNote = computed(() => {
  const tier = cost.value?.tier
  if (tier === 'peak') {
    return t('usagePeakPriceNote')
  }
  if (tier === 'mixed') {
    return t('usageMixedPriceNote')
  }
  return t('usageIdlePriceNote')
})

const contextUsage = computed(() => {
  const records = messageUsageRecords(props.message)
  const latest = records.at(-1)
  if (!latest || settings.contextLimit <= 0) {
    return null
  }
  const used =
    latest.input_tokens +
    latest.cache_creation_input_tokens +
    latest.cache_read_input_tokens +
    latest.output_tokens
  return {
    percent: Math.max(0, Math.min(100, Math.round((used / settings.contextLimit) * 100))),
    used,
    limit: settings.contextLimit,
  }
})

const conversationStats = computed(() => {
  const session = chat.activeId ? chat.sessionCache[chat.activeId] : undefined
  return getConversationStats(session ? getVisibleMessages(session) : [])
})

const formatDuration = (milliseconds: number | null) => {
  if (milliseconds === null) {
    return '—'
  }
  const value = Math.max(0, milliseconds)
  if (value === 0) {
    return t('usageDurationSeconds', { seconds: '0' })
  }
  if (value < 10_000) {
    return t('usageDurationSeconds', { seconds: Number((value / 1000).toFixed(1)).toString() })
  }
  const totalSeconds = Math.round(value / 1000)
  if (totalSeconds < 60) {
    return t('usageDurationSeconds', { seconds: String(totalSeconds) })
  }
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    if (seconds === 0) {
      return t('usageDurationHoursMinutes', {
        hours: String(hours),
        minutes: String(minutes),
      })
    }
    return t('usageDurationHoursMinutesSeconds', {
      hours: String(hours),
      minutes: String(minutes),
      seconds: String(seconds),
    })
  }
  return t('usageDurationMinutesSeconds', {
    minutes: String(minutes),
    seconds: String(seconds),
  })
}

const conversationRows = computed(() => {
  const stats = conversationStats.value
  return [
    {
      key: 'model',
      label: t('usageModelDuration'),
      value: formatDuration(stats.modelDurationMs),
    },
    {
      key: 'tool',
      label: t('usageToolDuration'),
      value: formatDuration(stats.toolDurationMs),
    },
    {
      key: 'ttft',
      label: t('usageAverageTtft'),
      value: formatDuration(stats.averageTtftMs),
    },
    {
      key: 'tps',
      label: t('usageOutputSpeed'),
      value:
        stats.outputTokensPerSecond === null
          ? '—'
          : `${Math.round(stats.outputTokensPerSecond).toLocaleString('en-US')} tok/s`,
    },
  ]
})

defineExpose({
  open: () => {
    open.value = true
  },
})
</script>

<template>
  <span ref="anchorRef" :class="styles.anchor">
    <IconButton
      :icon="IconUsageOutline16"
      :tooltip="t('messageUsageTitle')"
      tooltip-placement="bottom"
      :aria-expanded="open"
      @click="open = !open"
    />
  </span>
  <Teleport to="body">
    <Transition
      :enter-active-class="styles.sheetEnterActive"
      :leave-active-class="styles.sheetLeaveActive"
      :enter-from-class="styles.sheetEnterFrom"
      :leave-to-class="styles.sheetLeaveTo"
    >
      <div
        v-if="open && cost"
        :class="styles.backdrop"
        @click.self="close"
      >
        <section
          ref="sheetRef"
          role="dialog"
          aria-modal="true"
          :aria-label="t('messageUsageTitle')"
          :class="styles.sheet"
        >
          <div :class="styles.handle" aria-hidden="true" />
          <div :class="styles.header">
            <div :class="styles.titleRow">
              <IconUsageOutline16 />
              <span>{{ t('messageUsageTitle') }}</span>
            </div>
            <div :class="styles.total">
              <template v-if="cost.priced">
                {{ formatMoney(cost.totalCost) }} <span :class="styles.unit">元</span>
              </template>
              <template v-else>{{ t('usageCostUnavailable') }}</template>
            </div>
          </div>
          <div v-if="cost.priced" :class="styles.tier">{{ tierNote }}</div>
          <div :class="styles.divider" />
          <section v-for="part in parts" :key="part.key" :class="styles.part">
            <div :class="styles.partTitle">{{ part.label }}</div>
            <div v-if="cost.priced" :class="styles.row">
              <span>{{ t('usageUnitPrice') }}</span>
              <span>
                {{
                  cost.tier === 'mixed'
                    ? t('usagePriceVaries')
                    : `${part.price} ${t('usagePriceUnit')}`
                }}
              </span>
            </div>
            <div :class="styles.row">
              <span>{{ t('usageTokensLabel') }}</span>
              <span>{{ formatCount(part.tokens) }} tokens</span>
            </div>
            <div v-if="cost.priced" :class="styles.row">
              <span>{{ t('usageAmountLabel') }}</span>
              <span>{{ formatMoney(part.amount) }} 元</span>
            </div>
          </section>
          <div :class="styles.divider" />
          <div :class="[styles.row, styles.summaryRow]">
            <span>{{ t('usageConversationTitle') }}</span>
            <span>{{ t('usageConversationTurns', { rounds: conversationStats.rounds, steps: conversationStats.steps }) }}</span>
          </div>
          <div v-for="row in conversationRows" :key="row.key" :class="styles.row">
            <span>{{ row.label }}</span>
            <span :class="styles.value">{{ row.value }}</span>
          </div>
          <div v-if="contextUsage !== null" :class="styles.footer">
            <div :class="styles.contextRow">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="8" cy="8" r="5.8" fill="none" stroke="var(--dsw-alias-border-l1)" stroke-width="1.5" />
                <circle
                  cx="8"
                  cy="8"
                  r="5.8"
                  fill="none"
                  stroke="var(--dsw-alias-brand-primary)"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  pathLength="100"
                  :stroke-dasharray="`${contextUsage.percent} 100`"
                  transform="rotate(-90 8 8)"
                />
              </svg>
              <span>{{ t('usageContextUsed', { percent: contextUsage.percent }) }}</span>
            </div>
            <div :class="styles.contextTokens">
              {{ formatCount(contextUsage.used) }} / {{ formatCount(contextUsage.limit) }} tokens
            </div>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>
