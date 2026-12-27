<script setup lang="ts">
import { computed, ref } from 'vue'
import { useTranslate } from '@/i18n'
import IconButton from '@/components/base/IconButton.vue'
import {
  IconUsageOutline16,
} from '@/components/base/icons'
import {
  estimateMessageUsageCost,
  messageUsageRecords,
  usagePriceTableForModel,
} from '@/services/chat'
import type { AssistantMessage } from '@/services/chat'
import { useSettingsStore } from '@/stores/settings'
import {
  anchoredPositionStyle,
  useAnchoredPosition,
  useDismiss,
  VIEWPORT_PADDING,
} from '@/composables/useAnchoredPosition'
import styles from './MessageUsagePopover.module.css'

const props = defineProps<{ message: AssistantMessage }>()
const t = useTranslate()
const settings = useSettingsStore()
const open = ref(false)
const cost = computed(() => estimateMessageUsageCost(props.message))
const priceTable = computed(() => usagePriceTableForModel(props.message.model))
const { anchorRef, floatingRef, position } = useAnchoredPosition(open, {
  side: 'top',
  align: 'end',
  offset: 8,
})
const popoverStyle = computed(() => {
  const base = anchoredPositionStyle(position.value)
  const width = floatingRef.value?.getBoundingClientRect().width ?? 0
  if (!base || width <= 0) {
    return base
  }
  // 弹窗只跟随触发按钮的纵向位置，横向始终在视口中居中，避免靠近右边时被挤到左侧。
  return {
    ...base,
    left: `${Math.max(VIEWPORT_PADDING, (window.innerWidth - width) / 2)}px`,
  }
})
useDismiss(
  open,
  [anchorRef, floatingRef],
  () => {
    open.value = false
  }
)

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

const contextPercent = computed(() => {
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
  return Math.max(0, Math.min(100, Math.round((used / settings.contextLimit) * 100)))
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
  <Teleport v-if="open && cost" to="body">
    <div
      ref="floatingRef"
      role="dialog"
      :aria-label="t('messageUsageTitle')"
      :style="popoverStyle"
      :class="styles.popover"
    >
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
      <div v-if="contextPercent !== null" :class="styles.footer">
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
            :stroke-dasharray="`${contextPercent} 100`"
            transform="rotate(-90 8 8)"
          />
        </svg>
        <span>{{ t('usageContextUsed', { percent: contextPercent }) }}</span>
      </div>
    </div>
  </Teleport>
</template>
