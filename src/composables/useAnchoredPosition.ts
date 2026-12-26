import {
  computed,
  isRef,
  onBeforeUnmount,
  onMounted,
  ref,
  toValue,
  watch,
  type CSSProperties,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue'

/** 浮层与视口边缘的最小间距 */
export const VIEWPORT_PADDING = 8

export type Side = 'top' | 'bottom'
export type Align = 'start' | 'center' | 'end'

export type AnchoredPosition = {
  top: number
  left?: number
  right?: number
  maxHeight?: number
}

export type AnchoredOptions = {
  /** 优先出现的一侧，放不下时翻到另一侧 */
  side?: Side
  /** 相对触发元素的水平对齐方式 */
  align?: Align
  /** 水平方向的额外偏移，在按视口边缘收口之前叠加 */
  alignOffset?: number
  /** 与触发元素之间的间距 */
  offset?: number
  /**
   * 浮层纵向可用高度的上限。给出时按视口剩余空间收缩并允许滚动，
   * 未给出时按浮层自身高度整体摆放。
   */
  maxHeight?: number
  /** 判定「空间不足、需要翻面」的最小纵向空间 */
  minSpace?: number
  /**
   * 用触发元素的第一个子元素作为测量与对齐基准。触发元素自身不产生盒子时
   * （如 display: contents），它的 getBoundingClientRect 是空矩形。
   */
  measureFirstChild?: boolean
  /**
   * 浮层内容标识，变化时在绘制前同步重新测量。内容变化交给 ResizeObserver 会先按
   * 旧位置绘制一帧再回弹，所以需要这个同步入口。
   */
  measureKey?: unknown
}

/**
 * React 会给数字 style 值自动补 px，而 Vue 的 style 绑定不会；把定位结果转成等价的 CSS 对象。
 */
export const anchoredPositionStyle = (
  position: AnchoredPosition | null
): CSSProperties | undefined => {
  if (!position) {
    return undefined
  }
  return {
    top: `${position.top}px`,
    ...(position.left === undefined ? {} : { left: `${position.left}px` }),
    ...(position.right === undefined ? {} : { right: `${position.right}px` }),
    ...(position.maxHeight === undefined ? {} : { maxHeight: `${position.maxHeight}px` }),
  }
}

const clampLeft = (left: number, width: number) =>
  Math.max(VIEWPORT_PADDING, Math.min(left, window.innerWidth - width - VIEWPORT_PADDING))

const alignLeft = (anchor: DOMRect, width: number, align: Align, alignOffset: number) => {
  if (align === 'center') {
    return clampLeft(anchor.left + anchor.width / 2 - width / 2 + alignOffset, width)
  }
  if (align === 'end') {
    return Math.max(VIEWPORT_PADDING, anchor.right - width + alignOffset)
  }
  return clampLeft(anchor.left + alignOffset, width)
}

/** 只有一侧放得下时用那一侧；两侧都放得下用优先侧；都放不下时退到空间更大的一侧 */
const resolveSide = (spaceAbove: number, spaceBelow: number, preferred: Side, needed: number) => {
  const fitsAbove = spaceAbove >= needed
  const fitsBelow = spaceBelow >= needed
  if (fitsAbove && !fitsBelow) {
    return 'top'
  }
  if (fitsBelow && !fitsAbove) {
    return 'bottom'
  }
  if (fitsAbove) {
    return preferred
  }
  return spaceAbove > spaceBelow ? 'top' : 'bottom'
}

/**
 * 相对触发元素给浮层定位。浮层挂在 body 上并用 position: fixed 按视口坐标摆放，
 * 因此需要在挂载后测量自身尺寸：未测量到之前位置为 null。
 * 返回的 anchorRef / floatingRef 是 Vue 模板 ref，脚本中读取需要 `.value`。
 */
export const useAnchoredPosition = <T extends HTMLElement, F extends HTMLElement>(
  open: MaybeRefOrGetter<boolean>,
  {
    side = 'bottom',
    align = 'start',
    alignOffset = 0,
    offset = 4,
    maxHeight,
    minSpace = 160,
    measureFirstChild = false,
    measureKey,
  }: AnchoredOptions = {}
) => {
  const anchorRef = ref<T | null>(null) as Ref<T | null>
  const floatingRef = ref<F | null>(null) as Ref<F | null>
  const position = ref<AnchoredPosition | null>(null)
  // 调用方传入的可能是 Ref、getter 或普通布尔值；归一成响应式来源供 watch 追踪
  const isOpen = computed(() => toValue(open))
  const measure = computed(() => toValue(measureKey))

  /** 位置没有实际变化时不更新状态，避免重新测量引起多余渲染 */
  const applyPosition = (next: AnchoredPosition) => {
    const previous = position.value
    if (
      previous &&
      previous.top === next.top &&
      previous.left === next.left &&
      previous.right === next.right &&
      previous.maxHeight === next.maxHeight
    ) {
      return
    }
    position.value = next
  }

  /** 触发元素自身不产生盒子时（如 display: contents），用它第一个子元素测量 */
  const getAnchor = () =>
    measureFirstChild
      ? (anchorRef.value?.firstElementChild as HTMLElement | null)
      : anchorRef.value

  // 测量只在浮层打开且已挂载后进行
  const update = () => {
    const anchor = getAnchor()
    const floating = floatingRef.value
    if (!anchor || !floating) {
      return
    }
    const rect = anchor.getBoundingClientRect()
    const spaceAbove = rect.top - offset - VIEWPORT_PADDING
    const spaceBelow = window.innerHeight - rect.bottom - offset - VIEWPORT_PADDING

    if (maxHeight === undefined) {
      const { width, height } = floating.getBoundingClientRect()
      const resolved = resolveSide(spaceAbove, spaceBelow, side, height)
      applyPosition({
        top: resolved === 'top' ? rect.top - offset - height : rect.bottom + offset,
        left: alignLeft(rect, width, align, alignOffset),
      })
      return
    }

    const resolved = resolveSide(spaceAbove, spaceBelow, side, minSpace)
    const available = Math.max(0, resolved === 'top' ? spaceAbove : spaceBelow)
    // 内容比可用空间小时按内容收口，避免浮层留出多余空白
    const height = Math.max(40, Math.min(maxHeight, available, floating.scrollHeight + 2))
    applyPosition({
      top:
        resolved === 'top'
          ? Math.max(VIEWPORT_PADDING, rect.top - offset - height)
          : rect.bottom + offset,
      right: Math.max(VIEWPORT_PADDING, window.innerWidth - rect.right),
      maxHeight: height,
    })
  }

  let stopObserver: (() => void) | undefined
  const observe = () => {
    stopObserver?.()
    stopObserver = undefined
    if (!isOpen.value) {
      return
    }
    const floating = floatingRef.value
    if (!floating) {
      return
    }
    const anchor = getAnchor()
    const observer = new ResizeObserver(() => update())
    observer.observe(floating)
    if (anchor) {
      observer.observe(anchor)
    }
    window.addEventListener('scroll', update, { capture: true, passive: true })
    window.addEventListener('resize', update, { passive: true })
    stopObserver = () => {
      observer.disconnect()
      window.removeEventListener('scroll', update, { capture: true })
      window.removeEventListener('resize', update)
    }
  }

  // 打开时与内容变化时在 DOM patch 后同步测量（flush: post，绘制前）
  onMounted(() => {
    if (isOpen.value) {
      update()
    }
    observe()
  })
  watch(
    [isOpen, measure],
    () => {
      if (isOpen.value) {
        update()
      }
    },
    { flush: 'post' }
  )
  watch(
    [isOpen, anchorRef, floatingRef],
    () => {
      observe()
      if (isOpen.value) {
        update()
      }
    },
    { flush: 'post' }
  )
  watch(
    isOpen,
    (opened) => {
      if (!opened) {
        position.value = null
      }
    },
    { flush: 'post' }
  )
  onBeforeUnmount(() => stopObserver?.())

  return { anchorRef, floatingRef, position }
}

type DismissRef = Ref<HTMLElement | null> | { readonly current: HTMLElement | null }

/** 点击浮层与触发元素之外、或按 Esc 时关闭 */
export const useDismiss = (
  open: MaybeRefOrGetter<boolean>,
  refs: DismissRef[],
  onDismiss: () => void,
  { captureEscape = false }: { captureEscape?: boolean } = {}
) => {
  const isOpen = computed(() => toValue(open))
  let currentRefs = refs
  let currentOnDismiss = onDismiss

  let stopListeners: (() => void) | undefined
  const listen = () => {
    stopListeners?.()
    stopListeners = undefined
    if (!isOpen.value) {
      return
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      const inside = currentRefs.some((ref) => {
        const element = isRef(ref) ? ref.value : ref.current
        return element?.contains(target)
      })
      if (!inside) {
        currentOnDismiss()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return
      }
      if (captureEscape) {
        event.stopPropagation()
      }
      currentOnDismiss()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, captureEscape)
    stopListeners = () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, captureEscape)
    }
  }

  onMounted(listen)
  watch([isOpen, () => captureEscape, () => refs, () => onDismiss], listen, { flush: 'post' })
  onBeforeUnmount(() => stopListeners?.())

  // 回调在调用处读取最新的闭包；refs / onDismiss 改变时 watch 会重新绑定监听。
  watch(
    [() => refs, () => onDismiss],
    ([nextRefs, nextOnDismiss]) => {
      currentRefs = nextRefs
      currentOnDismiss = nextOnDismiss
    },
    { immediate: true }
  )
}

/** 悬停类浮层的进出延迟：同一时间只有一个待执行的切换 */
export const useDelayedOpen = () => {
  const open = ref(false)
  let timer = 0
  const setOpen = (next: boolean) => {
    open.value = next
  }
  onBeforeUnmount(() => window.clearTimeout(timer))
  const schedule = (next: boolean, delay: number) => {
    window.clearTimeout(timer)
    if (delay <= 0) {
      setOpen(next)
      return
    }
    timer = window.setTimeout(() => setOpen(next), delay)
  }
  const cancel = () => window.clearTimeout(timer)
  return { open, setOpen, schedule, cancel }
}
