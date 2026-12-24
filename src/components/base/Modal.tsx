import clsx from 'clsx'
import { Teleport } from 'vue'
import { defineVue, useEffect, useId, useRef, type ReactNode } from '../../lib/vue-compat.js'
import { useTranslate } from '../../i18n/index.js'
import { IconCloseOutline16 } from './icons.js'
import { IconButton } from './IconButton.js'
import styles from './Modal.module.css'

/** 当前打开的弹窗，后打开的在末尾；叠放时 Esc 只关闭最上层 */
const openModals: object[] = []

type Props = {
  title: ReactNode
  footer?: ReactNode
  /** 标题栏右侧显示关闭按钮 */
  closable?: boolean
  className?: string
  /** Vue JSX 里 class 是保留属性，调用方写成 class 时从 attrs 取 */
  class?: string
  /** 内容区的 class */
  mainClassName?: string
  onClose: () => void
}

/** 槽位里只放了 null / false 时视作没有子内容，与 React children 真值判断一致 */
const hasRenderableContent = (nodes: unknown): boolean => {
  if (nodes == null || nodes === false || nodes === '') {
    return false
  }
  if (Array.isArray(nodes)) {
    return nodes.some(hasRenderableContent)
  }
  return true
}

/** 遮罩 + 居中卡片，Esc / 点遮罩关闭 */
export const Modal = defineVue<Props>(
  ['title', 'footer', 'closable', 'className', 'mainClassName', 'onClose'],
  (props, { attrs, slots }) => {
    const t = useTranslate()
    const titleId = useId()
    const onCloseRef = useRef(props.onClose)
    onCloseRef.current = props.onClose
    useEffect(() => {
      const token = {}
      openModals.push(token)
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && openModals.at(-1) === token) {
          onCloseRef.current()
        }
      }
      document.addEventListener('keydown', onKeyDown)
      return () => {
        openModals.splice(openModals.indexOf(token), 1)
        document.removeEventListener('keydown', onKeyDown)
      }
    }, [])

    return () => {
      onCloseRef.current = props.onClose
      const children = slots.default?.()

      return (
        <Teleport to="body">
          <div
            class={styles.overlay}
            onMousedown={(event) => event.target === event.currentTarget && props.onClose()}
          >
            <div
              class={clsx(styles.content, props.className, attrs.class as string | undefined)}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
              <div class={styles.header}>
                <div id={titleId} class={styles.title}>
                  {props.title}
                </div>
                {props.closable ? (
                  <IconButton
                    class={styles.close}
                    tone="primary"
                    icon={<IconCloseOutline16 />}
                    aria-label={t('close')}
                    onClick={props.onClose}
                  />
                ) : null}
              </div>
              {hasRenderableContent(children) ? (
                <div class={clsx(styles.main, props.mainClassName)}>{children}</div>
              ) : null}
              {props.footer ? <div class={styles.footer}>{props.footer}</div> : null}
            </div>
          </div>
        </Teleport>
      )
    }
  }
)
