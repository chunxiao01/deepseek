import clsx from 'clsx'
import { defineVue } from '../../lib/vue-compat.js'
import styles from './Switch.module.css'

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  ariaLabel: string
  disabled?: boolean
}

/** 设置项用的开关；按钮语义，支持键盘空格/回车切换。 */
export const Switch = defineVue<Props>(
  ['checked', 'onChange', 'ariaLabel', 'disabled'],
  (props) => {
    return () => (
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        aria-label={props.ariaLabel}
        class={clsx(styles.switch, props.checked && styles.checked)}
        disabled={props.disabled ?? false}
        onClick={() => props.onChange(!props.checked)}
      >
        <span class={styles.thumb} />
      </button>
    )
  }
)
