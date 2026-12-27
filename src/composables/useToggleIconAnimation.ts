import { computed, onBeforeUnmount, ref, watch } from 'vue'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/**
 * 开关图标的形变进度（0 → 1 表示从起始帧播放到末帧）。
 *
 * 点击时从当前帧播放到新状态对应的端点，关闭即倒放；动画途中再次点击会从当前帧
 * 续播到新端点，而不是跳回起点。完整一轮耗时约等于 lastFrame / fps 秒。
 */
export function useToggleIconAnimation(active: () => boolean, lastFrame: number, fps: number) {
  const progress = ref(active() ? 1 : 0)
  let requestId: number | null = null
  let startProgress = progress.value
  let targetProgress = progress.value
  let startTime = 0
  let duration = 0

  const cancel = () => {
    if (requestId !== null) {
      cancelAnimationFrame(requestId)
      requestId = null
    }
  }

  const tick = (now: number) => {
    const fraction = Math.min(1, (now - startTime) / duration)
    progress.value = startProgress + (targetProgress - startProgress) * fraction
    if (fraction < 1) {
      requestId = requestAnimationFrame(tick)
      return
    }
    requestId = null
    progress.value = targetProgress
  }

  watch(active, (value) => {
    const target = value ? 1 : 0
    cancel()
    if (progress.value === target) return
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
      progress.value = target
      return
    }
    startProgress = progress.value
    targetProgress = target
    duration = (Math.abs(target - startProgress) * lastFrame * 1000) / fps
    startTime = performance.now()
    requestId = requestAnimationFrame(tick)
  })

  onBeforeUnmount(cancel)

  return computed(() => Math.round(progress.value * lastFrame))
}
