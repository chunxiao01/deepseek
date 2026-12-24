import { Teleport } from 'vue'
import { defineVue, useEffect, type MutableRef, type ReactNode } from '../../lib/vue-compat.js'
import { anchoredPositionStyle, useAnchoredPosition, useDelayedOpen } from '../base/anchored.js'
import styles from './HoverCard.module.css'

const ENTER_DELAY = 300
const LEAVE_DELAY = 100
const GAP = 6

export type HoverCardTrigger = (props: {
  domRef: MutableRef<HTMLSpanElement | null>
  domProps:
    | {
        onMouseenter: () => void
        onMouseleave: () => void
      }
    | undefined
}) => ReactNode

/** 悬停 300ms 后在触发元素下方显示卡片（放不下则上方），鼠标可移入卡片 */
export const HoverCard = defineVue<{ renderTrigger: HoverCardTrigger }>(
  ['renderTrigger'],
  (props, { slots }) => {
    const { open, schedule, cancel } = useDelayedOpen()
    const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
      open,
      { align: 'center', offset: GAP }
    )

    useEffect(() => () => cancel(), [cancel])

    return () => (
      <>
        {props.renderTrigger({
          domRef: anchorRef,
          domProps: {
            onMouseenter: () => schedule(true, ENTER_DELAY),
            onMouseleave: () => schedule(false, LEAVE_DELAY),
          },
        })}
        {open.value ? (
          <Teleport to="body">
            <div
              ref={floatingRef}
              class={styles.card}
              style={
                anchoredPositionStyle(position.value) ?? {
                  top: '0px',
                  left: '0px',
                  visibility: 'hidden',
                }
              }
              onMouseenter={cancel}
              onMouseleave={() => schedule(false, LEAVE_DELAY)}
            >
              {slots.default?.()}
            </div>
          </Teleport>
        ) : null}
      </>
    )
  }
)
