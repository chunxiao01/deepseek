<script setup lang="ts">
import { ref } from 'vue'
import { useTranslate } from '@/i18n'
import {
  IconCheckOutline16,
  IconCopyOutline16,
  IconDownloadOutline16,
  IconMaximizeOutline16,
} from '@/components/base/icons'
import { useToastStore } from '@/stores/toast'
import { copyText } from '@/utils/clipboard'
import { downloadCodeFile } from '@/utils/codeDownload'
import { NativeDownloadUnsupportedError } from '@/utils/saveBlob'
import styles from './CodeBlock.module.css'

const props = defineProps<{
  code: string
  infostring: string
  showDiagram: boolean
  onToggleDiagram?: () => void
  onFullscreen?: () => void
}>()

const t = useTranslate()
const toastStore = useToastStore()
const copied = ref(false)
const downloading = ref(false)

const copy = async () => {
  if (!(await copyText(props.code))) {
    toastStore.show({ key: 'copyFailed' })
    return
  }
  copied.value = true
  setTimeout(() => {
    copied.value = false
  }, 1500)
}

const download = async () => {
  if (downloading.value) {
    return
  }
  downloading.value = true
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
    downloading.value = false
  }
}
</script>

<template>
  <div :class="styles.container">
    <div v-if="onToggleDiagram" class="md-code-block-switch" :aria-label="t('mermaidSwitchLabel')">
      <button
        type="button"
        :class="styles.button"
        :aria-pressed="showDiagram"
        @click="!showDiagram && onToggleDiagram?.()"
      >
        {{ t('mermaidDiagram') }}
      </button>
      <button
        type="button"
        :class="styles.button"
        :aria-pressed="!showDiagram"
        @click="showDiagram && onToggleDiagram?.()"
      >
        {{ t('mermaidCode') }}
      </button>
    </div>
    <span v-else :class="styles.name">{{ infostring }}</span>
    <div :class="styles.trailing">
      <button type="button" :class="styles.button" @click="copy">
        <IconCheckOutline16 v-if="copied" />
        <IconCopyOutline16 v-else />
        <span>{{ t(copied ? 'copied' : 'copy') }}</span>
      </button>
      <button
        type="button"
        :class="styles.button"
        :disabled="downloading"
        :aria-busy="downloading"
        @click="download"
      >
        <IconDownloadOutline16 />
        <span>{{ t('download') }}</span>
      </button>
      <button
        v-if="onFullscreen"
        type="button"
        :class="styles.button"
        :aria-label="t('fullscreen')"
        @click="onFullscreen"
      >
        <IconMaximizeOutline16 />
        <span>{{ t('fullscreen') }}</span>
      </button>
    </div>
  </div>
</template>
