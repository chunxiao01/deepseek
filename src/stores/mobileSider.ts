import { defineStore } from 'pinia'
import { ref } from 'vue'
import { resolvePinia } from '@/stores/pinia'

/** 移动端侧边栏抽屉：顶栏菜单按钮打开，点遮罩、切换会话或开启新对话后关闭 */
export const useMobileSiderStore = defineStore('mobileSider', () => {
  const open = ref(false)
  const openMobileSider = () => {
    open.value = true
  }
  const closeMobileSider = () => {
    open.value = false
  }
  return { open, openMobileSider, closeMobileSider }
})

const mobileSiderStore = () => useMobileSiderStore(resolvePinia())

export const openMobileSider = () => mobileSiderStore().openMobileSider()

export const closeMobileSider = () => mobileSiderStore().closeMobileSider()
