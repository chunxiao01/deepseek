<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate, type TranslationKey } from '@/i18n'
import IconButton from '@/components/base/IconButton.vue'
import { IconRefreshOutline16 } from '@/components/base/icons'
import { getUserBalance, type UserBalance } from '@/services/api'
import {
  emptyUsageTotals,
  loadUsageSummary,
  localDateKey,
  type UsageDay,
  type UsageSummary,
  type UsageTotals,
} from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import { useSettingsStore } from '@/stores/settings'
import styles from './UsageSettings.module.css'

const t = useTranslate()
const settings = useSettingsStore()
const { apiKey } = storeToRefs(settings)
const chatStore = useChatStore()

const balance = ref<UserBalance | null>(null)
const balanceLoading = ref(false)
const balanceError = ref<string | null>(null)
const balanceUpdatedAt = ref<number | null>(null)
let balanceController: AbortController | undefined

const loadBalance = async () => {
  balanceController?.abort()
  const key = apiKey.value
  if (!key) {
    balanceController = undefined
    balance.value = null
    balanceError.value = null
    balanceLoading.value = false
    balanceUpdatedAt.value = null
    return
  }
  const controller = new AbortController()
  balanceController = controller
  balanceLoading.value = true
  balanceError.value = null
  try {
    const next = await getUserBalance(key, controller.signal)
    if (balanceController !== controller) {
      return
    }
    balance.value = next
    balanceUpdatedAt.value = Date.now()
  } catch (error) {
    if (controller.signal.aborted || balanceController !== controller) {
      return
    }
    balance.value = null
    balanceError.value = error instanceof Error ? error.message : String(error)
  } finally {
    if (balanceController === controller) {
      balanceLoading.value = false
      balanceController = undefined
    }
  }
}

const usage = ref<UsageSummary | null>(null)
const usageLoading = ref(true)
const usageError = ref(false)

const loadUsage = async () => {
  usageLoading.value = true
  usageError.value = false
  try {
    usage.value = await loadUsageSummary(chatStore.sessionCache)
  } catch {
    usageError.value = true
  } finally {
    usageLoading.value = false
  }
}

onMounted(() => {
  void loadBalance()
  void loadUsage()
})

watch(apiKey, () => {
  void loadBalance()
})

onBeforeUnmount(() => {
  balanceController?.abort()
  balanceController = undefined
})

const currencySymbols: Record<string, string> = { CNY: '¥', USD: '$' }

const formatInteger = (value: number) => value.toLocaleString('en-US')

const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString(settings.locale, {
    hour: '2-digit',
    minute: '2-digit',
  })

const rangeOptions: { value: 7 | 30 | 90; label: TranslationKey }[] = [
  { value: 7, label: 'usageRange7' },
  { value: 30, label: 'usageRange30' },
  { value: 90, label: 'usageRange90' },
]
const rangeDays = ref<7 | 30 | 90>(7)

type ChartDay = UsageDay & { timestamp: number }

const chartDays = computed<ChartDay[]>(() => {
  const count = rangeDays.value
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const byDate = new Map((usage.value?.days ?? []).map((day) => [day.date, day]))
  const result: ChartDay[] = []
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(today)
    date.setDate(today.getDate() - offset)
    const key = localDateKey(date.getTime())
    const found = byDate.get(key)
    result.push({
      date: key,
      timestamp: date.getTime(),
      cacheHitInput: found?.cacheHitInput ?? 0,
      cacheMissInput: found?.cacheMissInput ?? 0,
      output: found?.output ?? 0,
      requests: found?.requests ?? 0,
    })
  }
  return result
})

const rangeTotals = computed<UsageTotals>(() => {
  const totals = emptyUsageTotals()
  for (const day of chartDays.value) {
    totals.cacheHitInput += day.cacheHitInput
    totals.cacheMissInput += day.cacheMissInput
    totals.output += day.output
    totals.requests += day.requests
  }
  return totals
})

const rangeTokenTotal = computed(
  () => rangeTotals.value.cacheHitInput + rangeTotals.value.cacheMissInput + rangeTotals.value.output
)

const maxDayTotal = computed(() =>
  Math.max(
    0,
    ...chartDays.value.map((day) => day.cacheHitInput + day.cacheMissInput + day.output)
  )
)

const dayTotal = (day: UsageDay) => day.cacheHitInput + day.cacheMissInput + day.output

const barHeight = (day: UsageDay) =>
  maxDayTotal.value === 0 ? 0 : (dayTotal(day) / maxDayTotal.value) * 100

const segmentHeight = (value: number, total: number) => (total === 0 ? 0 : (value / total) * 100)

const hoveredIndex = ref<number | null>(null)
const activeDay = computed(() =>
  hoveredIndex.value === null ? null : (chartDays.value[hoveredIndex.value] ?? null)
)

watch(rangeDays, () => {
  hoveredIndex.value = null
})

const dayLabel = (timestamp: number) => {
  const date = new Date(timestamp)
  return `${date.getMonth() + 1}/${date.getDate()}`
}

const showAxisLabel = (index: number) => {
  const count = chartDays.value.length
  if (index === count - 1) {
    return true
  }
  const step = count === 7 ? 1 : count === 30 ? 5 : 15
  return index % step === 0
}

const dayAriaLabel = (day: ChartDay) =>
  `${dayLabel(day.timestamp)}: ${t('usageInputCacheHit')} ${formatInteger(day.cacheHitInput)}, ${t('usageInputCacheMiss')} ${formatInteger(day.cacheMissInput)}, ${t('usageOutput')} ${formatInteger(day.output)}`
</script>

<template>
  <section :class="styles.panel" :aria-label="t('usageTitle')">
    <div :class="styles.intro">
      <h3 :class="styles.title">{{ t('usageTitle') }}</h3>
      <p :class="styles.description">{{ t('usageDescription') }}</p>
    </div>

    <div :class="styles.block">
      <div :class="styles.blockHeader">
        <h4 :class="styles.blockTitle">{{ t('usageBalanceTitle') }}</h4>
        <div :class="styles.balanceActions">
          <span v-if="balanceUpdatedAt" :class="styles.updatedAt">
            {{ t('usageUpdatedAt', { time: formatTime(balanceUpdatedAt) }) }}
          </span>
          <IconButton
            :icon="IconRefreshOutline16"
            :tooltip="t('usageRefresh')"
            :disabled="balanceLoading || !apiKey"
            :class="balanceLoading ? styles.spinning : undefined"
            @click="loadBalance"
          />
        </div>
      </div>

      <div v-if="!apiKey" :class="styles.state">{{ t('usageBalanceMissingKey') }}</div>
      <div v-else-if="balanceLoading" :class="styles.state" role="status">
        {{ t('usageBalanceLoading') }}
      </div>
      <div v-else-if="balanceError" :class="[styles.state, styles.error]" role="alert">
        {{ t('usageBalanceError', { message: balanceError }) }}
      </div>
      <div v-else-if="!balance?.balance_infos.length" :class="styles.state">
        {{ t('usageBalanceEmpty') }}
      </div>
      <div v-else :class="styles.balances">
        <div
          v-for="info in balance.balance_infos"
          :key="info.currency"
          :class="styles.balanceItem"
        >
          <div :class="styles.balanceTotal">
            <span :class="styles.symbol">{{ currencySymbols[info.currency] ?? info.currency }}</span>
            <span>{{ info.total_balance }}</span>
            <span v-if="currencySymbols[info.currency]" :class="styles.currencyCode">
              {{ info.currency }}
            </span>
          </div>
          <div :class="styles.balanceMeta">
            <span>{{ t('usageBalanceToppedUp') }} {{ info.topped_up_balance }}</span>
            <span>{{ t('usageBalanceGranted') }} {{ info.granted_balance }}</span>
          </div>
        </div>
        <div v-if="balance && !balance.is_available" :class="[styles.state, styles.warning]">
          {{ t('usageBalanceUnavailable') }}
        </div>
      </div>
    </div>

    <div :class="styles.block">
      <div :class="styles.tokenHeader">
        <div>
          <h4 :class="styles.blockTitle">{{ t('usageTokenTitle') }}</h4>
          <p :class="styles.tokenDescription">{{ t('usageTokenDescription') }}</p>
        </div>
      </div>

      <div v-if="usageLoading" :class="styles.state" role="status">{{ t('usageLoading') }}</div>
      <div v-else-if="usageError" :class="[styles.state, styles.error]" role="alert">
        {{ t('usageLoadFailed') }}
      </div>
      <div v-else-if="!usage || usage.totals.requests === 0" :class="styles.state">
        {{ t('usageNoData') }}
      </div>
      <template v-else>
        <div :class="styles.cards">
          <div :class="styles.card">
            <span :class="[styles.dot, styles.dotHit]" />
            <span :class="styles.cardLabel">{{ t('usageInputCacheHit') }}</span>
            <strong :class="styles.cardValue">{{ formatInteger(rangeTotals.cacheHitInput) }}</strong>
          </div>
          <div :class="styles.card">
            <span :class="[styles.dot, styles.dotMiss]" />
            <span :class="styles.cardLabel">{{ t('usageInputCacheMiss') }}</span>
            <strong :class="styles.cardValue">{{ formatInteger(rangeTotals.cacheMissInput) }}</strong>
          </div>
          <div :class="styles.card">
            <span :class="[styles.dot, styles.dotOutput]" />
            <span :class="styles.cardLabel">{{ t('usageOutput') }}</span>
            <strong :class="styles.cardValue">{{ formatInteger(rangeTotals.output) }}</strong>
          </div>
        </div>

        <div :class="styles.chartHeader">
          <div>
            <div :class="styles.chartTitle">{{ t('usageChartTitle') }}</div>
            <div :class="styles.rangeMeta">
              {{ t('usageRangeTotal', { count: formatInteger(rangeTokenTotal) }) }} ·
              {{ t('usageRequestCount', { count: rangeTotals.requests }) }}
            </div>
          </div>
          <div :class="styles.ranges" role="group" :aria-label="t('usageChartTitle')">
            <button
              v-for="option in rangeOptions"
              :key="option.value"
              type="button"
              :aria-pressed="rangeDays === option.value"
              :class="[styles.rangeButton, rangeDays === option.value && styles.rangeActive]"
              @click="rangeDays = option.value"
            >
              {{ t(option.label) }}
            </button>
          </div>
        </div>

        <div :class="styles.legend">
          <span><i :class="[styles.dot, styles.dotHit]" />{{ t('usageInputCacheHit') }}</span>
          <span><i :class="[styles.dot, styles.dotMiss]" />{{ t('usageInputCacheMiss') }}</span>
          <span><i :class="[styles.dot, styles.dotOutput]" />{{ t('usageOutput') }}</span>
        </div>

        <div v-if="rangeTokenTotal === 0" :class="styles.chartEmpty">{{ t('usageNoData') }}</div>
        <div v-else :class="styles.chartWrap">
          <div :class="styles.chart">
            <button
              v-for="(day, index) in chartDays"
              :key="day.date"
              type="button"
              :class="[styles.day, activeDay === day && styles.dayActive]"
              :aria-label="dayAriaLabel(day)"
              @mouseenter="hoveredIndex = index"
              @focus="hoveredIndex = index"
              @click="hoveredIndex = index"
            >
              <span :class="styles.barArea">
                <span :class="styles.bar" :style="{ height: `${barHeight(day)}%` }">
                  <span
                    :class="[styles.segment, styles.segHit]"
                    :style="{ height: `${segmentHeight(day.cacheHitInput, dayTotal(day))}%` }"
                  />
                  <span
                    :class="[styles.segment, styles.segMiss]"
                    :style="{ height: `${segmentHeight(day.cacheMissInput, dayTotal(day))}%` }"
                  />
                  <span
                    :class="[styles.segment, styles.segOutput]"
                    :style="{ height: `${segmentHeight(day.output, dayTotal(day))}%` }"
                  />
                </span>
              </span>
              <span :class="styles.axisLabel">
                <template v-if="showAxisLabel(index)">{{ dayLabel(day.timestamp) }}</template>
              </span>
            </button>
          </div>
          <div :class="styles.chartDetail">
            <template v-if="activeDay">
              <strong>{{ dayLabel(activeDay.timestamp) }}</strong>
              <span>{{ t('usageInputCacheHit') }} {{ formatInteger(activeDay.cacheHitInput) }}</span>
              <span>{{ t('usageInputCacheMiss') }} {{ formatInteger(activeDay.cacheMissInput) }}</span>
              <span>{{ t('usageOutput') }} {{ formatInteger(activeDay.output) }}</span>
            </template>
            <span v-else>{{ t('usageChartHint') }}</span>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>
