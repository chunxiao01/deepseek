import clsx from 'clsx'
import { defineVue } from '../../lib/vue-compat.js'
import { IconCheckOutline16 } from './icons.js'
import styles from './Checkbox.module.css'

type Props = {
  checked: boolean
  indeterminate?: boolean
  onChange: (checked: boolean) => void
  ariaLabel: string
  disabled?: boolean
}

/** 勾选框；支持半选（indeterminate），用于列表的全选状态。 */
export const Checkbox = defineVue<Props>(
  ['checked', 'indeterminate', 'onChange', 'ariaLabel', 'disabled'],
  (props) => {
    return () => (
      <button
        type="button"
        role="checkbox"
        aria-checked={props.indeterminate ? 'mixed' : props.checked}
        aria-label={props.ariaLabel}
        class={clsx(styles.checkbox, (props.checked || props.indeterminate) && styles.checked)}
        disabled={props.disabled ?? false}
        onClick={() => props.onChange(!props.checked)}
      >
        {props.indeterminate ? (
          <span class={styles.dash} />
        ) : props.checked ? (
          <IconCheckOutline16 />
        ) : null}
      </button>
    )
  }
)
