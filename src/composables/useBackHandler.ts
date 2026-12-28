import { onBeforeUnmount, onMounted } from 'vue'
import { registerBackHandler } from '@/services/backButton'

/** 组件挂载期间注册返回键/手势处理器；handler 返回 true 表示已消费此次返回。 */
export const useBackHandler = (handler: () => boolean, priority = 0) => {
  let unregister: (() => void) | undefined
  onMounted(() => {
    unregister = registerBackHandler(handler, priority)
  })
  onBeforeUnmount(() => {
    unregister?.()
    unregister = undefined
  })
}
