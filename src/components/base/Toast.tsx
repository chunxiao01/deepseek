import clsx from 'clsx'
import { defineVue } from '../../lib/vue-compat.js'
import { useTranslate } from '../../i18n/index.js'
import { IconToastError16 } from './icons.js'
import { useToast } from './toastState.js'
import styles from './Toast.module.css'

export const Toast = defineVue([], () => {
  const t = useTranslate()
  const toast = useToast((state) => state)

  return () => {
    const { id, message } = toast.value
    if (!message) {
      return null
    }
    if (typeof message === 'string') {
      return (
        <div key={id} class={styles.toast} role="status">
          {message}
        </div>
      )
    }
    const error = message.type === 'error'
    return (
      <div key={id} class={clsx(styles.toast, error && styles.error)} role="status">
        {error ? (
          <span class={styles.icon}>
            <IconToastError16 />
          </span>
        ) : null}
        <span class={styles.content}>
          {t(message.key, message.params)}
          {message.link ? (
            <a class={styles.link} href={message.link.href} target="_blank" rel="noreferrer">
              {t(message.link.key)}
            </a>
          ) : null}
        </span>
      </div>
    )
  }
})
