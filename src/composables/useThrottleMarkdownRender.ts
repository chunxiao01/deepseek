import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
} from 'vue'

/** 两次更新的最长间隔 */
const MAX_WAIT = 2000
/** 上次渲染耗时的倍数，过了这段时间才允许下次更新 */
const TIME_CONSUMING_RATE = 2

/**
 * 流式过程中按渲染耗时节流 Markdown 内容的更新：
 * 更新输出时记录开始时间，提交后按耗时 × TIME_CONSUMING_RATE（不超过 MAX_WAIT）
 * 算出下次允许更新的时间点；新内容在到期时更新，连续输入合并为最新内容。
 * 关闭节流时直接返回最新内容。
 */
export const useThrottleMarkdownRender = (
  content: MaybeRefOrGetter<string>,
  enable: MaybeRefOrGetter<boolean>,
): ComputedRef<string> => {
  const contentRef = computed(() => toValue(content))
  const enableRef = computed(() => toValue(enable))
  // 首次渲染从挂载时开始计时
  let startedAt = performance.now()
  let updatableAt = 0
  let clearTimer: (() => void) | undefined
  const output = ref(contentRef.value)

  const markUpdated = () => {
    const now = performance.now()
    updatableAt = now + Math.min(MAX_WAIT, (now - startedAt) * TIME_CONSUMING_RATE)
  }

  const schedule = () => {
    clearTimer?.()
    clearTimer = undefined
    if (!enableRef.value) {
      return
    }
    const input = contentRef.value
    const update = () => {
      startedAt = performance.now()
      output.value = input
    }
    const delay = updatableAt - performance.now()
    if (delay <= 0) {
      update()
      return
    }
    const timer = setTimeout(update, delay)
    clearTimer = () => clearTimeout(timer)
  }

  onMounted(() => {
    markUpdated()
    schedule()
  })
  watch(output, markUpdated, { flush: 'post' })
  watch([contentRef, enableRef], schedule, { flush: 'post' })
  onBeforeUnmount(() => clearTimer?.())

  return computed(() => (enableRef.value ? output.value : contentRef.value))
}
