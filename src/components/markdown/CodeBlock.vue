<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import Prism from 'prismjs'
import { useTranslate } from '@/i18n'
import { useDismiss } from '@/composables/useAnchoredPosition'
import { useBackHandler } from '@/composables/useBackHandler'
import {
  getHighlightLang,
  isHighlightLoaded,
  loadHighlight,
} from '@/services/markdown'
import { normalizeDisplayCode, splitHighlightedHtml } from '@/utils/highlightLines'
import {
  IconCheckOutline16,
  IconCloseOutline16,
  IconCopyOutline16,
  IconDownloadOutline16,
} from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import { useToastStore } from '@/stores/toast'
import { copyText } from '@/utils/clipboard'
import { downloadCodeFile } from '@/utils/codeDownload'
import { NativeDownloadUnsupportedError } from '@/utils/saveBlob'
import CodeInfoRow from './CodeInfoRow.vue'
import MermaidDiagram from './MermaidDiagram.vue'
import styles from './CodeBlock.module.css'

const props = defineProps<{ code: string; infostring: string; loading?: boolean }>()
const t = useTranslate()
const toastStore = useToastStore()

const isMermaid = computed(() => props.infostring.toLowerCase() === 'mermaid')
const showDiagram = ref(true)
// 语言包注册在全局 Prism 上，每次渲染直接判断；加载完成后触发一次重渲染
const version = ref(0)
const rerender = () => {
  version.value += 1
}
const lang = computed(() => getHighlightLang(props.infostring))
const loaded = computed(() => {
  // Prism 语言包是模块级全局状态，rerender 后重新判断是否已加载。
  void version.value
  const currentLang = lang.value
  return currentLang !== null && isHighlightLoaded(currentLang)
})
watch(
  [lang, loaded],
  ([currentLang, isLoaded], _previous, onCleanup) => {
    if (currentLang === null || isLoaded) {
      return
    }
    let unmounted = false
    loadHighlight(currentLang).then(() => {
      if (!unmounted) {
        rerender()
      }
    })
    onCleanup(() => {
      unmounted = true
    })
  },
  { immediate: true },
)
const highlightCode = (source: string) => {
  const currentLang = lang.value
  const name = currentLang !== null && loaded.value ? currentLang : 'plaintext'
  return Prism.highlight(source, Prism.languages[name]!, name)
}
const renderedHtml = computed(() => highlightCode(props.code))
const highlightedLines = computed(() =>
  splitHighlightedHtml(highlightCode(normalizeDisplayCode(props.code)))
)
const toggleDiagram = () => {
  showDiagram.value = !showDiagram.value
}

const fullscreen = ref(false)
const viewerRef = ref<HTMLElement | null>(null)
const copiedFull = ref(false)
const downloadingFull = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
const openFullscreen = () => {
  fullscreen.value = true
}
const closeFullscreen = () => {
  fullscreen.value = false
}
useDismiss(fullscreen, [viewerRef], closeFullscreen)
useBackHandler(() => {
  if (!fullscreen.value) {
    return false
  }
  closeFullscreen()
  return true
}, 3000)
const copyFull = async () => {
  if (!(await copyText(props.code))) {
    toastStore.show({ key: 'copyFailed' })
    return
  }
  copiedFull.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copiedFull.value = false
  }, 1500)
}
const downloadFull = async () => {
  if (downloadingFull.value) {
    return
  }
  downloadingFull.value = true
  try {
    const result = await downloadCodeFile(props.code, props.infostring)
    toastStore.show(
      result.location
        ? { key: 'codeDownloadSaved', params: { location: result.location } }
        : { key: 'codeDownloaded' }
    )
  } catch (error) {
    if (error instanceof NativeDownloadUnsupportedError) {
      toastStore.show({ key: 'codeDownloadUnsupported' })
    } else {
      toastStore.show({
        key: 'codeDownloadFailed',
        params: { message: error instanceof Error ? error.message : String(error) },
      })
    }
  } finally {
    downloadingFull.value = false
  }
}
onBeforeUnmount(() => clearTimeout(copiedTimer))
</script>

<template>
  <div class="md-code-block">
    <div class="md-code-block-banner">
      <CodeInfoRow
        :code="code"
        :infostring="infostring"
        :show-diagram="showDiagram"
        :on-toggle-diagram="isMermaid ? toggleDiagram : undefined"
        :on-fullscreen="openFullscreen"
      />
    </div>
    <MermaidDiagram v-if="isMermaid && showDiagram" :code="code" :loading="loading ?? false" />
    <pre v-else v-html="renderedHtml"></pre>
  <Teleport to="body">
    <div
      v-if="fullscreen"
      ref="viewerRef"
      role="dialog"
      aria-modal="true"
      :aria-label="t('fullscreen')"
      :class="styles.fullscreen"
    >
      <div :class="styles.fullscreenHeader">
        <span :class="styles.fullscreenTitle">
          {{ infostring || t('codeBlock') }}
        </span>
        <div :class="styles.fullscreenActions">
          <IconButton
            :icon="copiedFull ? IconCheckOutline16 : IconCopyOutline16"
            :tooltip="t(copiedFull ? 'copied' : 'copy')"
            tooltip-placement="bottom"
            @click="copyFull"
          />
          <IconButton
            :icon="IconDownloadOutline16"
            :tooltip="t('download')"
            tooltip-placement="bottom"
            :disabled="downloadingFull"
            @click="downloadFull"
          />
          <IconButton
            :icon="IconCloseOutline16"
            :tooltip="t('close')"
            tooltip-placement="bottom"
            @click="closeFullscreen"
          />
        </div>
      </div>
      <div :class="styles.fullscreenBody">
        <div v-if="isMermaid && showDiagram" :class="styles.fullscreenDiagram">
          <MermaidDiagram :code="code" :loading="loading ?? false" />
        </div>
        <div v-else class="md-code-block" :class="styles.fullscreenBlock">
          <div :class="styles.fullscreenCode">
            <div
              v-for="(line, index) in highlightedLines"
              :key="index"
              :class="styles.codeLine"
            >
              <span :class="styles.lineNumber" aria-hidden="true">{{ index + 1 }}</span>
              <code :class="styles.lineCode" v-html="line"></code>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
  </div>
</template>
