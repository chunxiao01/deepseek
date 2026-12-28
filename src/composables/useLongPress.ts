import { onBeforeUnmount } from 'vue'

type LongPressOptions = {
  enabled?: () => boolean
  delay?: number
  moveTolerance?: number
}

const isInteractiveTarget = (target: EventTarget | null) =>
  target instanceof Element &&
  Boolean(
    target.closest(
      'button,a,input,textarea,select,video,audio,[contenteditable="true"],[role="button"]'
    )
  )

/**
 * 触摸/鼠标长按菜单触发器。
 * 移动超过阈值时取消，避免与列表滚动和普通点击冲突；原生右键菜单同样接管。
 */
export const useLongPress = (
  onTrigger: (x: number, y: number) => void,
  options: LongPressOptions = {}
) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  let activePointer: number | null = null
  let startX = 0
  let startY = 0

  const clear = () => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    activePointer = null
  }
  const canTrigger = (event: Event) => {
    if (options.enabled && !options.enabled()) {
      return false
    }
    return !isInteractiveTarget(event.target)
  }
  const onPointerdown = (event: PointerEvent) => {
    if ((event.pointerType === 'mouse' && event.button !== 0) || !event.isPrimary) {
      return
    }
    if (!canTrigger(event)) {
      return
    }
    clear()
    activePointer = event.pointerId
    startX = event.clientX
    startY = event.clientY
    timer = setTimeout(() => {
      timer = undefined
      if (activePointer !== event.pointerId) {
        return
      }
      activePointer = null
      window.getSelection()?.removeAllRanges()
      onTrigger(startX, startY)
    }, options.delay ?? 420)
  }
  const onPointermove = (event: PointerEvent) => {
    if (activePointer !== event.pointerId) {
      return
    }
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > (options.moveTolerance ?? 8)) {
      clear()
    }
  }
  const onPointerup = (event: PointerEvent) => {
    if (activePointer === event.pointerId) {
      clear()
    }
  }
  const onContextmenu = (event: MouseEvent) => {
    if (!canTrigger(event)) {
      return
    }
    event.preventDefault()
    clear()
    window.getSelection()?.removeAllRanges()
    onTrigger(event.clientX, event.clientY)
  }

  onBeforeUnmount(clear)

  return {
    onPointerdown,
    onPointermove,
    onPointerup,
    onPointercancel: onPointerup,
    onContextmenu,
  }
}
