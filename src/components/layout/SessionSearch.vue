<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useTranslate } from '@/i18n'
import { IconCloseOutline16, IconSearchOutline16 } from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import { useChatStore } from '@/stores/chat'
import { useMobileSiderStore } from '@/stores/mobileSider'
import { useDismiss } from '@/composables/useAnchoredPosition'
import { useBackHandler } from '@/composables/useBackHandler'
import {
  loadSessionSearchDocs,
  searchSessions,
  selectSession,
  splitQuery,
  type SessionSearchDoc,
  type SessionSearchHit,
} from '@/services/chat'
import styles from './SessionSearch.module.css'

/**
 * 对话历史搜索：参考官网的模态搜索弹窗。点击搜索图标后打开带遮罩的弹窗，
 * 没有关键词时只显示搜索条；输入后弹窗展开结果区，实时过滤标题与正文。
 * 点击或回车打开对应会话；输入框右侧保留关闭图标，点遮罩或按 Esc 也可关闭。
 */
const props = defineProps<{ open: boolean; onClose: () => void }>()

const t = useTranslate()
const chatStore = useChatStore()
const mobileSiderStore = useMobileSiderStore()
const query = ref('')
const docs = ref<SessionSearchDoc[] | null>(null)
const active = ref(0)
const panelRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const itemRefs = ref<(HTMLElement | undefined)[]>([])
let loadVersion = 0

useDismiss(
  () => props.open,
  [panelRef],
  () => props.onClose(),
)
useBackHandler(() => {
  if (!props.open) {
    return false
  }
  props.onClose()
  return true
}, 900)

const tokens = computed(() => splitQuery(query.value))
const searching = computed(() => tokens.value.length > 0)
const loading = computed(() => docs.value === null)
const hits = computed<SessionSearchHit[]>(() =>
  searching.value && docs.value ? searchSessions(docs.value, query.value) : [],
)
const current = computed(() => Math.min(active.value, Math.max(0, hits.value.length - 1)))

watch(
  () => props.open,
  (open) => {
    loadVersion += 1
    if (!open) {
      return
    }
    query.value = ''
    active.value = 0
    itemRefs.value = []
    docs.value = null
    const version = loadVersion
    // 打开时重建索引：期间可能有对话被编辑、导入或删除，旧索引会过期。
    void loadSessionSearchDocs(chatStore.sessionCache)
      .then((loaded) => {
        if (version === loadVersion) {
          docs.value = loaded
        }
      })
      .catch(() => {
        // 读取失败时按空索引处理，面板仍可关闭后重开。
        if (version === loadVersion) {
          docs.value = []
        }
      })
    void nextTick(() => inputRef.value?.focus())
  },
  { immediate: true },
)

watch(current, async (index) => {
  await nextTick()
  itemRefs.value[index]?.scrollIntoView({ block: 'nearest' })
})

onBeforeUnmount(() => {
  loadVersion += 1
})

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 把命中的关键词标出来；关键词已在过滤时统一小写，这里按不区分大小写切分。 */
const highlightParts = (text: string) => {
  const words = tokens.value
  if (words.length === 0) {
    return [{ text, match: false }]
  }
  const pattern = new RegExp(`(${words.map(escapeRegExp).join('|')})`, 'gi')
  const lowered = new Set(words)
  return text
    .split(pattern)
    .filter((part) => part !== '')
    .map((part) => ({ text: part, match: lowered.has(part.toLowerCase()) }))
}

const setItemRef = (index: number, element: unknown) => {
  itemRefs.value[index] = element instanceof HTMLElement ? element : undefined
}

const onInput = (event: Event) => {
  query.value = (event.target as HTMLInputElement).value
  active.value = 0
}

const openHit = (hit: SessionSearchHit) => {
  selectSession(hit.id)
  mobileSiderStore.closeMobileSider()
  props.onClose()
}

const onKeyDown = (event: KeyboardEvent) => {
  if (event.isComposing) {
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const length = hits.value.length
    if (length === 0) {
      return
    }
    const step = event.key === 'ArrowDown' ? 1 : -1
    active.value = (current.value + step + length) % length
  } else if (event.key === 'Enter' && hits.value.length > 0) {
    event.preventDefault()
    const hit = hits.value[current.value]
    if (hit) {
      openHit(hit)
    }
  }
}
</script>

<template>
  <Teleport v-if="props.open" to="body">
    <div :class="styles.backdrop" @click.self="props.onClose()">
      <div
        ref="panelRef"
        role="dialog"
        aria-modal="true"
        :aria-label="t('searchSessions')"
        :class="[styles.dialog, searching && styles.dialogSearching]"
      >
        <div :class="[styles.searchRow, searching && styles.searchRowActive]">
          <span :class="styles.searchIcon"><IconSearchOutline16 /></span>
          <input
            ref="inputRef"
            :class="styles.input"
            role="searchbox"
            type="text"
            :aria-controls="searching ? 'session-search-results' : undefined"
            :value="query"
            :placeholder="t('searchSessionsPlaceholder')"
            :aria-label="t('searchSessionsPlaceholder')"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            @input="onInput"
            @keydown="onKeyDown"
          />
          <span :class="styles.divider" aria-hidden="true" />
          <IconButton
            size="xs"
            :icon="IconCloseOutline16"
            :tooltip="t('close')"
            :class="styles.closeButton"
            @click="props.onClose()"
          />
        </div>
        <div
          v-if="searching"
          id="session-search-results"
          :class="styles.list"
          role="listbox"
          :aria-label="t('searchSessions')"
        >
          <div v-if="loading" :class="styles.hint" role="status">
            {{ t('searchSessionsLoading') }}
          </div>
          <div v-else-if="hits.length === 0" :class="styles.hint" role="status">
            {{
              chatStore.sessions.length === 0
                ? t('searchSessionsNoHistory')
                : t('searchSessionsEmpty')
            }}
          </div>
          <template v-else>
            <button
              v-for="(hit, index) in hits"
              :key="hit.id"
              :ref="(element) => setItemRef(index, element)"
              type="button"
              role="option"
              :aria-selected="index === current"
              :class="[styles.item, index === current && styles.itemActive]"
              @mouseenter="active = index"
              @click="openHit(hit)"
            >
              <span :class="styles.itemTitle">
                <template
                  v-for="(part, partIndex) in highlightParts(hit.title || t('untitledChat'))"
                  :key="partIndex"
                >
                  <mark v-if="part.match" :class="styles.mark">{{ part.text }}</mark>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
              <span v-if="hit.snippet" :class="styles.itemSnippet">
                <template v-for="(part, partIndex) in highlightParts(hit.snippet)" :key="partIndex">
                  <mark v-if="part.match" :class="styles.mark">{{ part.text }}</mark>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
            </button>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>
