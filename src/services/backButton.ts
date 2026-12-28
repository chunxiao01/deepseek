type BackHandler = () => boolean

type BackEntry = {
  priority: number
  order: number
  handler: BackHandler
}

const entries = new Set<BackEntry>()
let order = 0

/**
 * 注册 Android 返回键/手势处理器。
 * 返回 true 表示已消费（关闭了某个浮层或退出了某个模式），否则继续交给下层处理。
 * 数值越大越先执行；同优先级时后注册的先执行。
 */
export const registerBackHandler = (handler: BackHandler, priority = 0) => {
  const entry: BackEntry = { priority, order: ++order, handler }
  entries.add(entry)
  return () => {
    entries.delete(entry)
  }
}

/** 调用当前所有返回处理器；全部未消费时返回 false，由原生按默认行为退出/回到桌面。 */
export const handleBack = (): boolean => {
  const ordered = Array.from(entries).sort(
    (a, b) => b.priority - a.priority || b.order - a.order
  )
  for (const entry of ordered) {
    try {
      if (entry.handler()) {
        return true
      }
    } catch (error) {
      console.error('[back] handler failed', error)
    }
  }
  return false
}

/** 暴露给 Android 原生 OnBackPressedCallback 调用。 */
export const bindBackDispatcher = () => {
  const target = window as typeof window & { __dsHandleBack?: () => boolean }
  const dispatcher = () => handleBack()
  target.__dsHandleBack = dispatcher
  return () => {
    if (target.__dsHandleBack === dispatcher) {
      delete target.__dsHandleBack
    }
  }
}
