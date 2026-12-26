import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { resolvePinia } from '@/stores/pinia'
import type { Source } from '@/services/chat'

/** 右侧「搜索结果」面板：同一入口再次点击收起，换入口时替换内容 */
export const useSearchPanelStore = defineStore('searchPanel', () => {
  /** 打开面板的入口，用于判断再次点击是否收起 */
  const entry = ref<string | null>(null)
  const sources = shallowRef<Source[]>([])

  const toggleSearchPanel = (nextEntry: string, nextSources: Source[]) => {
    if (entry.value === nextEntry) {
      entry.value = null
      sources.value = []
    } else {
      entry.value = nextEntry
      sources.value = nextSources
    }
  }

  const closeSearchPanel = () => {
    entry.value = null
    sources.value = []
  }

  return { entry, sources, toggleSearchPanel, closeSearchPanel }
})

const searchPanelStore = () => useSearchPanelStore(resolvePinia())

export const toggleSearchPanel = (entry: string, sources: Source[]) =>
  searchPanelStore().toggleSearchPanel(entry, sources)

export const closeSearchPanel = () => searchPanelStore().closeSearchPanel()
