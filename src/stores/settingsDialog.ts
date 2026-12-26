import { defineStore } from 'pinia'
import { ref } from 'vue'
import { resolvePinia } from '@/stores/pinia'
import { useSettingsStore } from '@/stores/settings'

/** 设置弹窗的分组：通用设置 / 对话与上下文 / 搭档 / 数据管理 */
export type SettingsSection = 'general' | 'chat' | 'partner' | 'data'

/** 设置弹窗：侧边栏底部、没有 API Key 时的操作与 401 提示都可以打开；section 为打开时选中的分组 */
export const useSettingsDialogStore = defineStore('settingsDialog', () => {
  const open = ref(false)
  const section = ref<SettingsSection>('general')

  const openSettings = (next: SettingsSection) => {
    section.value = next
    open.value = true
  }

  const closeSettings = () => {
    open.value = false
  }

  /** 没有 API Key 时打开设置并选中 API Key 所在的「数据管理」，返回是否已有 Key */
  const ensureApiKey = () => {
    if (useSettingsStore(resolvePinia()).apiKey) {
      return true
    }
    openSettings('data')
    return false
  }

  return { open, section, openSettings, closeSettings, ensureApiKey }
})

const settingsDialogStore = () => useSettingsDialogStore(resolvePinia())

export const openSettings = (section: SettingsSection) => settingsDialogStore().openSettings(section)

export const closeSettings = () => settingsDialogStore().closeSettings()

export const ensureApiKey = () => settingsDialogStore().ensureApiKey()
