import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { resolvePinia } from '@/stores/pinia'
import type { LinkedMessage } from '@/i18n'

const DURATION = 3000
/** 带链接时多留一些时间，方便点击 */
const LINK_DURATION = 5000
let timer = 0

/** 轻提示：同一时间只显示一条，新的替换旧的，到时自动消失；文案在渲染时按当前语言翻译 */
export const useToastStore = defineStore('toast', () => {
  const id = ref(0)
  const message = shallowRef<LinkedMessage | string | null>(null)

  const show = (next: LinkedMessage | string) => {
    window.clearTimeout(timer)
    id.value += 1
    message.value = next
    const duration = typeof next !== 'string' && next.link ? LINK_DURATION : DURATION
    timer = window.setTimeout(() => {
      message.value = null
    }, duration)
  }

  return { id, message, show }
})

const toastStore = () => useToastStore(resolvePinia())

export const showToast = (message: LinkedMessage | string) => toastStore().show(message)
