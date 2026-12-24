import clsx from 'clsx'
import { Teleport } from 'vue'
import { defineVue, useState, type ReactNode } from '../../lib/vue-compat.js'
import { anchoredPositionStyle, useAnchoredPosition, useDismiss } from './anchored.js'
import styles from './Menu.module.css'

export type MenuOption = {
  key: string
  label: string
  icon: ReactNode
  danger?: boolean
  onSelect: () => void
}

type Props = {
  options: MenuOption[]
  children: (props: { open: boolean; toggle: () => void }) => ReactNode
}

/** 点击触发，向下展开；点外部或 Esc 关闭 */
export const Menu = defineVue<Props>(['options', 'children'], (props) => {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  // 左侧对齐并再左移 5px，让菜单文字与触发元素图标对齐
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    { align: 'start', alignOffset: -5, offset: 4 }
  )
  useDismiss(open, [anchorRef, floatingRef], close)

  return () => (
    <>
      <span ref={anchorRef} class={styles.anchor}>
        {props.children({ open: open.value, toggle: () => setOpen((value) => !value) })}
      </span>
      {open.value ? (
        <Teleport to="body">
          <div
            ref={floatingRef}
            class={styles.menu}
            style={anchoredPositionStyle(position.value)}
            role="menu"
          >
            {props.options.map((option) => (
              <div
                key={option.key}
                role="menuitem"
                class={clsx(styles.option, option.danger && styles.danger)}
                onClick={() => {
                  setOpen(false)
                  option.onSelect()
                }}
              >
                <span class={styles.icon}>{option.icon}</span>
                {option.label}
              </div>
            ))}
          </div>
        </Teleport>
      ) : null}
    </>
  )
})
