<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Prism from 'prismjs'
import {
  getHighlightLang,
  isHighlightLoaded,
  loadHighlight,
} from '@/services/markdown'
import CodeInfoRow from './CodeInfoRow.vue'
import MermaidDiagram from './MermaidDiagram.vue'

const props = defineProps<{ code: string; infostring: string; loading?: boolean }>()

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
const renderedHtml = computed(() => {
  const currentLang = lang.value
  const name = currentLang !== null && loaded.value ? currentLang : 'plaintext'
  return Prism.highlight(props.code, Prism.languages[name]!, name)
})
const toggleDiagram = () => {
  showDiagram.value = !showDiagram.value
}
</script>

<template>
  <div class="md-code-block">
    <div class="md-code-block-banner">
      <CodeInfoRow
        :code="code"
        :infostring="infostring"
        :show-diagram="showDiagram"
        :on-toggle-diagram="isMermaid ? toggleDiagram : undefined"
      />
    </div>
    <MermaidDiagram v-if="isMermaid && showDiagram" :code="code" :loading="loading ?? false" />
    <pre v-else v-html="renderedHtml"></pre>
  </div>
</template>
