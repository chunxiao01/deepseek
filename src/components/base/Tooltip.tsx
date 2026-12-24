import { Teleport, type CSSProperties } from 'vue'
import { defineVue, useEffect, useMemo, type ReactNode } from '../../lib/vue-compat.js'
import { useIsMobile } from '../../app/viewport.js'
import { anchoredPositionStyle, useAnchoredPosition, useDelayedOpen } from './anchored.js'
import styles from './Tooltip.module.css'

export type TooltipPlacement = 'top' | 'bottom'

const ENTER_DELAY = 100
const HIDDEN_STYLE: CSSProperties = { top: '0px', left: '0px', visibility: 'hidden' }

type Props = {
  content: ReactNode
  placement?: TooltipPlacement
}

/**
 * 悬停 100ms 后出现，离开立即消失，移动端不显示。
 * 触发元素外包一层 display: contents，不影响布局。
 */
export const Tooltip = defineVue<Props>(['content', 'placement'], (props, { slots }) => {
  const isMobile = useIsMobile()
  const { open, setOpen, schedule, cancel } = useDelayedOpen()
  const measureKey = useMemo(() => props.content)
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    {
      side: props.placement ?? 'top',
      align: 'center',
      measureFirstChild: true,
      measureKey,
    }
  )

  useEffect(() => () => cancel(), [cancel])

  // 滚动时收起提示。
  useEffect(() => {
    if (!open.value) {
      return
    }
    const onScroll = () => setOpen(false)
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  }, [open, setOpen])

  return () => {
    const visible = open.value && !isMobile.value && Boolean(props.content)

    return (
      <>
        <span
          ref={anchorRef}
          class={styles.trigger}
          onMouseenter={() => schedule(true, ENTER_DELAY)}
          onMouseleave={() => schedule(false, 0)}
        >
          {slots.default?.()}
        </span>
        {visible ? (
          <Teleport to="body">
            <div
              ref={floatingRef}
              role="tooltip"
              class={styles.tooltip}
              style={anchoredPositionStyle(position.value) ?? HIDDEN_STYLE}
            >
              {props.content}
            </div>
          </Teleport>
        ) : null}
      </>
    )
  }
})
