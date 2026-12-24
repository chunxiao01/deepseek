import clsx from 'clsx'
import type { ButtonHTMLAttributes } from 'vue'
import { defineVue } from '../../lib/vue-compat.js'
import styles from './Button.module.css'

type Props = ButtonHTMLAttributes & {
  variant?: 'primary' | 'outlined' | 'danger' | 'dangerOutlined'
  size?: 'l' | 'm' | 's'
  block?: boolean
} & Record<string, unknown>

export const Button = defineVue<Props>(['variant', 'size', 'block'], (props, { attrs, slots }) => {
  return () => {
    const { class: className, className: legacyClassName, ...rest } = attrs
    return (
      <button
        type="button"
        class={clsx(
          styles.button,
          styles[props.variant ?? 'primary'],
          styles[props.size ?? 'l'],
          props.block && styles.block,
          className as string | undefined,
          legacyClassName as string | undefined
        )}
        {...rest}
      >
        {slots.default?.()}
      </button>
    )
  }
})
