import clsx from 'clsx'
import { computed, Teleport, type VNode } from 'vue'
import { defineVue, useState } from '../../lib/vue-compat.js'
import { anchoredPositionStyle, useAnchoredPosition, useDismiss } from './anchored.js'
import { IconCheckOutline16, IconChevronDownOutline14 } from './icons.js'
import styles from './Select.module.css'

export type SelectOption<T extends string> = { value: T; label: string; lang?: string }

type SelectProps<T extends string> = {
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  placeholder?: string
  ariaLabel?: string
  className?: string
  /** Vue JSX 里 class 是保留属性，调用方写成 class 时从 attrs 取 */
  class?: string
  disabled?: boolean
}

/**
 * 胶囊形选择器：触发器高 36px、圆角 18px、浅灰底，下拉菜单选中项右侧打勾；
 * 点外部或 Esc 关闭。value 不匹配任何选项时触发器显示 placeholder。
 */
const SelectImpl = defineVue<SelectProps<string>>(
  ['value', 'options', 'onChange', 'placeholder', 'ariaLabel', 'className', 'disabled'],
  (props, { attrs }) => {
    const [open, setOpen] = useState(false)
    const current = computed(() => props.options.find((option) => option.value === props.value))
    // 菜单贴右侧展开，最多 320px 高，超出在菜单内滚动
    const { anchorRef, floatingRef, position } = useAnchoredPosition<
      HTMLButtonElement,
      HTMLDivElement
    >(open, { align: 'end', maxHeight: 320, minSpace: 160 })
    // Esc 只关菜单，不让外层弹窗一起关闭
    useDismiss(open, [anchorRef, floatingRef], () => setOpen(false), { captureEscape: true })

    return () => {
      const selected = current.value
      return (
        <>
          <button
            ref={anchorRef}
            type="button"
            class={clsx(
              styles.trigger,
              open.value && styles.open,
              props.className,
              attrs.class as string | undefined
            )}
            aria-label={props.ariaLabel}
            aria-haspopup="listbox"
            aria-expanded={open.value}
            disabled={props.disabled ?? false}
            onClick={() => setOpen((value) => !value)}
          >
            {selected ? (
              <span lang={selected.lang}>{selected.label}</span>
            ) : (
              <span class={styles.placeholder}>{props.placeholder}</span>
            )}
            <span class={styles.arrow}>
              <IconChevronDownOutline14 />
            </span>
          </button>
          {open.value && !props.disabled ? (
            <Teleport to="body">
              <div
                ref={floatingRef}
                class={styles.menu}
                style={anchoredPositionStyle(position.value)}
                role="listbox"
                aria-label={props.ariaLabel}
              >
                {props.options.map((option) => (
                  <div
                    key={option.value}
                    role="option"
                    lang={option.lang}
                    aria-selected={option.value === props.value}
                    class={styles.option}
                    onClick={() => {
                      setOpen(false)
                      props.onChange(option.value)
                    }}
                  >
                    <span>{option.label}</span>
                    {option.value === props.value ? <IconCheckOutline16 /> : null}
                  </div>
                ))}
              </div>
            </Teleport>
          ) : null}
        </>
      )
    }
  }
)

/** 泛型组件：保留源 Select 按选项值类型推导 onChange 参数的类型行为 */
export const Select = SelectImpl as unknown as <T extends string>(
  props: SelectProps<T>
) => VNode
