import clsx from 'clsx'
import { computed } from 'vue'
import { useTranslate } from '../../i18n/index.js'
import { formatSize, getExtension } from '../../services/attachments.js'
import { defineVue } from '../../lib/vue-compat.js'
import { IconCloseFill14, IconRefreshOutline16 } from '../base/icons.js'
import { FileIcon } from './FileIcon.js'
import type { FileViewLink } from './useFileView.js'
import styles from './FileCard.module.css'

/**
 * 文档文件卡片：图标 + 文件名 + 「扩展名 大小」或状态文案。
 * 输入框内失败时描边和说明标红；可重试时显示刷新图标，不可重试时常显红色删除按钮。
 * 消息里的不可重试文件保留普通边框和状态说明。
 */
export const FileCard = defineVue<{
  name: string
  size: number
  status?: 'uploading' | 'done' | 'error'
  error?: string
  onRetry?: () => void
  onRemove?: () => void
  link?: FileViewLink
}>(
  ['name', 'size', 'status', 'error', 'onRetry', 'onRemove', 'link'],
  (props) => {
    const t = useTranslate()
    const ext = computed(() => getExtension(props.name))
    const status = computed(() => props.status ?? 'done')

    const renderIcon = () => {
      if (status.value === 'uploading') {
        return <span class={styles.spinner} />
      }
      if (status.value === 'error' && props.onRetry) {
        return <IconRefreshOutline16 />
      }
      return <FileIcon ext={ext.value} />
    }

    const description = computed(() => {
      if (status.value === 'uploading') {
        return t('uploadFileStatusUploading')
      }
      if (status.value === 'error') {
        return props.error ?? t('uploadFileStatusFailed')
      }
      // 不可重试（过大、格式不支持）时保留文件图标并显示原因
      return [ext.value, formatSize(props.size)].filter(Boolean).join(' ')
    })

    const onClick = computed(() => (status.value === 'error' ? props.onRetry : undefined))
    const fileLink = computed(() => (status.value === 'done' ? props.link : undefined))
    const title = computed(() =>
      status.value === 'error'
        ? props.onRetry
          ? t('uploadRetry', { message: description.value })
          : description.value
        : props.name
    )

    return () => (
      <div
        class={clsx(
          styles.card,
          props.onRemove && styles.editable,
          status.value === 'error' && (props.onRemove || props.onRetry) && styles.failed,
          (onClick.value || fileLink.value) && styles.clickable
        )}
        title={title.value}
        onClick={onClick.value}
      >
        <div class={clsx(styles.icon, status.value === 'error' && props.onRetry && styles.retry)}>
          {renderIcon()}
        </div>
        <div class={styles.content}>
          <div class={styles.caption}>{props.name}</div>
          <div class={styles.subCaption}>{description.value}</div>
        </div>
        {fileLink.value && <a {...fileLink.value} aria-label={props.name} />}
        {props.onRemove ? (
          <button
            type="button"
            class={clsx(
              styles.remove,
              status.value === 'error' && !props.onRetry && styles.invalidRemove
            )}
            aria-label={t('delete')}
            onClick={(event: MouseEvent) => {
              event.stopPropagation()
              props.onRemove?.()
            }}
          >
            <IconCloseFill14 />
          </button>
        ) : null}
      </div>
    )
  }
)
