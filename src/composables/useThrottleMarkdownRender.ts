import {
  computed,
  onBeforeUnmount,
  ref,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
} from 'vue'

/** 新文本按这个时间窗口渐进追平；积压越多每帧揭示越多，但不会整段弹出。 */
const CATCH_UP_WINDOW = 160
/** 单帧最多揭示的字符数，避免极端突发时一帧刷出大段文本。 */
const MAX_STEP = 32

/** 根据当前积压和帧间隔计算本帧最多可显示的字符数（始终至少 1，避免停顿）。 */
export const revealAdvance = (
  backlog: number,
  elapsedMs: number,
  windowMs = CATCH_UP_WINDOW
) => {
  if (backlog <= 0) {
    return 0
  }
  const progress = Math.min(1, Math.max(0, elapsedMs) / windowMs)
  return Math.min(backlog, MAX_STEP, Math.max(1, Math.ceil(backlog * progress)))
}

const safeLength = (text: string, length: number) => {
  if (length <= 0 || length >= text.length) {
    return Math.min(length, text.length)
  }
  // 不把代理对（emoji 等）从中间切开，避免闪现半个替换字符。
  const code = text.charCodeAt(length - 1)
  return code >= 0xd800 && code <= 0xdbff ? length + 1 : length
}

/**
 * 流式输出时按帧渐进展示 Markdown：
 * 不再每来一个网络分片就整块替换，而是保留最新目标文本，用动画帧把新字符平滑追平。
 * 关闭节流或非流式状态直接返回完整内容；当流结束时继续揭示剩余的一小段。
 */
export const useThrottleMarkdownRender = (
  content: MaybeRefOrGetter<string>,
  enable: MaybeRefOrGetter<boolean>,
): ComputedRef<string> => {
  const contentRef = computed(() => toValue(content))
  const enableRef = computed(() => toValue(enable))
  const output = ref(contentRef.value)
  let frame = 0
  let settling = false
  let lastTick = 0

  const reduceMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const tick = (now: number) => {
    frame = 0
    if (!settling) {
      return
    }
    const target = contentRef.value
    if (output.value === target) {
      settling = false
      lastTick = 0
      return
    }
    if (!target.startsWith(output.value)) {
      // 引用标记等非追加改动直接同步，避免从头重新播放整段文字。
      output.value = target
      settling = false
      lastTick = 0
      return
    }
    const elapsed = lastTick === 0 ? 16 : Math.max(8, Math.min(48, now - lastTick))
    lastTick = now
    const backlog = target.length - output.value.length
    const next = safeLength(
      target,
      output.value.length +
        revealAdvance(backlog, elapsed, enableRef.value ? CATCH_UP_WINDOW : 48)
    )
    output.value = target.slice(0, next)
    if (output.value !== target) {
      frame = requestAnimationFrame(tick)
    } else {
      settling = false
      lastTick = 0
    }
  }

  const schedule = () => {
    if (!frame && settling) {
      frame = requestAnimationFrame(tick)
    }
  }

  const sync = () => {
    const target = contentRef.value
    if (reduceMotion()) {
      output.value = target
      settling = false
      return
    }
    if (!target.startsWith(output.value)) {
      output.value = target
      settling = false
      return
    }
    if (output.value === target) {
      if (!enableRef.value) {
        settling = false
      }
      return
    }
    // 流进行中必须渐进显示；流结束后若还有少量积压，也继续按帧追平而不是瞬间弹出。
    settling = true
    schedule()
  }

  watch([contentRef, enableRef], sync, { flush: 'post' })

  onBeforeUnmount(() => {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    settling = false
  })

  return computed(() => output.value)
}
