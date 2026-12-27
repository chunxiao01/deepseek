<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate, type TranslationKey } from '@/i18n'
import IconButton from '@/components/base/IconButton.vue'
import Select from '@/components/base/Select.vue'
import Switch from '@/components/base/Switch.vue'
import { IconRefreshOutline16 } from '@/components/base/icons'
import { getAvailableModels, type AvailableModel } from '@/services/api'
import { formatTokenCount } from '@/services/chat'
import { useSettingsStore } from '@/stores/settings'
import styles from './ModelSettings.module.css'

const t = useTranslate()
const settings = useSettingsStore()
const { apiKey, model, reasoningEffort, thinking } = storeToRefs(settings)

const models = ref<AvailableModel[] | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
let controller: AbortController | undefined

const effortLabelKeys: Record<string, TranslationKey> = {
  minimal: 'reasoningEffortMinimal',
  low: 'reasoningEffortLow',
  medium: 'reasoningEffortMedium',
  high: 'reasoningEffortHigh',
  xhigh: 'reasoningEffortXHigh',
  ultra: 'reasoningEffortUltra',
  max: 'reasoningEffortMax',
}

const effortLabel = (level: string) => {
  const key = effortLabelKeys[level]
  return key ? t(key) : level
}

const selectedModel = computed(() => models.value?.find((item) => item.id === model.value))
const effortLevels = computed(() => selectedModel.value?.effort?.supportedLevels ?? [])
const effectiveEffort = computed(() => {
  const levels = effortLevels.value
  if (levels.length === 0) {
    return ''
  }
  const saved = reasoningEffort.value
  if (saved && levels.includes(saved)) {
    return saved
  }
  const fallback = selectedModel.value?.effort?.defaultLevel
  if (fallback && levels.includes(fallback)) {
    return fallback
  }
  return levels.includes('high') ? 'high' : (levels[0] ?? '')
})

const modelOptions = computed(() =>
  (models.value ?? []).map((item) => ({ value: item.id, label: item.name ?? item.id }))
)
const effortOptions = computed(() =>
  effortLevels.value.map((level) => ({ value: level, label: effortLabel(level) }))
)
const contextMeta = computed(() => {
  const selected = selectedModel.value
  if (!selected || (!selected.contextWindow && !selected.maxOutputTokens)) {
    return ''
  }
  return t('settingsModelContext', {
    context: selected.contextWindow ? formatTokenCount(selected.contextWindow) : '—',
    output: selected.maxOutputTokens ? formatTokenCount(selected.maxOutputTokens) : '—',
  })
})

/** 如果保存的模型或档位已不在接口返回列表里，回退到当前可用项，避免继续发送无效参数。 */
const normalizeSelection = (list: AvailableModel[]) => {
  if (list.length === 0) {
    return
  }
  let selected = list.find((item) => item.id === model.value)
  if (!selected) {
    selected = list.find((item) => item.id === 'deepseek-flash') ?? list[0]
    if (selected) {
      settings.setModel(selected.id)
    }
  }
  const levels = selected?.effort?.supportedLevels ?? []
  const saved = reasoningEffort.value
  if (levels.length > 0 && saved && !levels.includes(saved)) {
    const fallback =
      selected?.effort?.defaultLevel && levels.includes(selected.effort.defaultLevel)
        ? selected.effort.defaultLevel
        : levels.includes('high')
          ? 'high'
          : levels[0]
    if (fallback) {
      settings.setReasoningEffort(fallback)
    }
  }
}

const loadModels = async () => {
  controller?.abort()
  const key = apiKey.value
  if (!key) {
    controller = undefined
    models.value = null
    loading.value = false
    error.value = null
    return
  }
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = null
  try {
    const list = await getAvailableModels(key, current.signal)
    if (controller !== current) {
      return
    }
    models.value = list
    normalizeSelection(list)
  } catch (cause) {
    if (current.signal.aborted || controller !== current) {
      return
    }
    models.value = null
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    if (controller === current) {
      loading.value = false
      controller = undefined
    }
  }
}

const changeModel = (id: string) => {
  settings.setModel(id)
  const next = models.value?.find((item) => item.id === id)
  const levels = next?.effort?.supportedLevels ?? []
  const saved = reasoningEffort.value
  if (levels.length > 0 && saved && !levels.includes(saved)) {
    settings.setReasoningEffort(next?.effort?.defaultLevel ?? levels[0] ?? null)
  }
}

onMounted(() => {
  void loadModels()
})

watch(apiKey, () => {
  void loadModels()
})

onBeforeUnmount(() => {
  controller?.abort()
  controller = undefined
})
</script>

<template>
  <section :class="styles.panel" :aria-label="t('settingsModelTitle')">
    <div :class="styles.header">
      <div :class="styles.heading">
        <h3 :class="styles.title">{{ t('settingsModelTitle') }}</h3>
        <p :class="styles.description">{{ t('settingsModelDescription') }}</p>
      </div>
      <IconButton
        :icon="IconRefreshOutline16"
        :tooltip="t('settingsModelRefresh')"
        :disabled="loading || !apiKey"
        :class="loading ? styles.spinning : undefined"
        @click="loadModels"
      />
    </div>

    <div v-if="!apiKey" :class="styles.state">{{ t('settingsModelMissingKey') }}</div>
    <div v-else-if="loading" :class="styles.state" role="status">
      {{ t('settingsModelLoading') }}
    </div>
    <div v-else-if="error" :class="[styles.state, styles.error]" role="alert">
      {{ t('settingsModelError', { message: error }) }}
    </div>
    <div v-else-if="models && models.length === 0" :class="styles.state">
      {{ t('settingsModelEmpty') }}
    </div>
    <template v-else-if="models">
      <div :class="styles.fields">
        <div :class="styles.field">
          <span :class="styles.fieldLabel">{{ t('settingsModelNameLabel') }}</span>
          <Select
            :value="model"
            :options="modelOptions"
            :on-change="changeModel"
            :aria-label="t('settingsModelNameLabel')"
            :class="styles.select"
          />
          <span :class="styles.meta">{{ t('settingsModelId', { id: model }) }}</span>
          <span v-if="contextMeta" :class="styles.meta">{{ contextMeta }}</span>
        </div>
        <div :class="styles.field">
          <span :class="styles.fieldLabel">{{ t('settingsModelEffortLabel') }}</span>
          <Select
            :value="effectiveEffort"
            :options="effortOptions"
            :on-change="settings.setReasoningEffort"
            :aria-label="t('settingsModelEffortLabel')"
            :disabled="effortLevels.length === 0"
            :class="styles.select"
          />
          <span v-if="effortLevels.length === 0" :class="styles.meta">
            {{ t('settingsModelEffortUnavailable') }}
          </span>
          <span v-else :class="styles.meta">{{ t('settingsModelEffortApplied') }}</span>
        </div>
      </div>
      <div :class="styles.thinkingRow">
        <div :class="styles.thinkingText">
          <span :class="styles.fieldLabel">{{ t('settingsModelThinkingLabel') }}</span>
          <span :class="styles.meta">
            {{ thinking ? t('settingsModelThinkingOn') : t('settingsModelThinkingOff') }}
          </span>
        </div>
        <Switch
          :checked="thinking"
          :on-change="settings.setThinking"
          :ariaLabel="t('settingsModelThinkingLabel')"
        />
      </div>
    </template>
  </section>
</template>
