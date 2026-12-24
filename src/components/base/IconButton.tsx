import clsx from 'clsx'
import type { ButtonHTMLAttributes } from 'vue'
import { defineVue, type ReactNode } from '../../lib/vue-compat.js'
import { Tooltip, type TooltipPlacement } from './Tooltip.js'
import styles from './IconButton.module.css'

type Props = Omit<ButtonHTMLAttributes, 'title'> & {
  icon: ReactNode
  size?: 'xs' | 'm' | 'xl'
  tone?: 'tertiary' | 'primary'
  tooltip?: string
  tooltipPlacement?: TooltipPlacement
} & Record<string, unknown>

/**
 * xs 为 28px（图标 16px）、m 为 34px、xl 为 44px（图标 20px）。
 * tooltip 同时作为无障碍名称；没有 tooltip 的按钮通过 aria-label 提供名称
 */
export const IconButton = defineVue<Props>(
  ['icon', 'size', 'tone', 'tooltip', 'tooltipPlacement'],
  (props, { attrs }) => {
    return () => {
      const { class: className, className: legacyClassName, ...rest } = attrs
      const button = (
        <button
          type="button"
          class={clsx(
            styles.button,
            styles[props.size ?? 'xs'],
            styles[props.tone ?? 'tertiary'],
            className as string | undefined,
            legacyClassName as string | undefined
          )}
          aria-label={props.tooltip}
          {...rest}
        >
          {props.icon}
        </button>
      )
      return props.tooltip ? (
        <Tooltip content={props.tooltip} placement={props.tooltipPlacement}>
          {button}
        </Tooltip>
      ) : (
        button
      )
    }
  }
)
