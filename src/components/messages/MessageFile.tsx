import clsx from 'clsx'
import { defineVue, useState } from '../../lib/vue-compat.js'
import { useTranslate } from '../../i18n/index.js'
import { useUploads } from '../../services/attachments.js'
import type { FileAttachment } from '../../services/chat/types.js'
import { IconPhotoErrorFill20, IconRefreshOutline16 } from '../base/icons.js'
import { Tooltip } from '../base/Tooltip.js'
import { FileCard } from '../files/FileCard.js'
import { useFileView } from '../files/useFileView.js'
import styles from './MessageFile.module.css'

/** 历史或失效附件的补传状态：只在还没有 serverId 时显示 */
const useUploadState = (getFile: () => FileAttachment) =>
  useUploads((state) => {
    const file = getFile()
    if (file.serverId) {
      return null
    }
    const task = state.tasks[file.id]
    return task?.status === 'uploading' || task?.status === 'error' ? task : null
  })

/**
 * 消息里的附件：
 * - 图片：纯图片显示 120×120 缩略图，与文件混排时为 64×64；上传中显示 loading 蒙层，
 *   上传失败显示品牌色描边 + 中心重试图标（可重试）或 photo-error 图标（不可重试）。
 * - 文件：显示文件卡片。
 */
export const MessageFile = defineVue<{
  file: FileAttachment
  /** 本条消息补传失败且可重试时提供 */
  onRetry: (() => void) | null
}>(['file', 'onRetry'], (props) => {
  const t = useTranslate()
  const { image, url, link } = useFileView(props.file.id, props.file.name)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const upload = useUploadState(() => props.file)

  return () => {
    const imageValue = image.value
    const urlValue = url.value
    const linkValue = link.value
    const uploadTask = upload.value
    const uploading = uploadTask?.status === 'uploading'
    const failed = uploadTask?.status === 'error'
    const errorText =
      uploadTask?.status === 'error'
        ? t(uploadTask.error.key, uploadTask.error.params)
        : undefined
    const retryable = failed && uploadTask?.status === 'error' && uploadTask.retryable
    const retry = retryable ? props.onRetry : null

    if (imageValue && urlValue !== null) {
      const preview = urlValue ? (
        failedUrl.value === urlValue ? (
          <span class={styles.failedIcon} role="img" aria-label={props.file.name}>
            <IconPhotoErrorFill20 />
          </span>
        ) : (
          <img
            src={urlValue}
            alt={props.file.name}
            onError={() => setFailedUrl(urlValue)}
          />
        )
      ) : null

      // 上传中：本地原件已在 IndexedDB，先垫在蒙层下显示，避免只有一块灰色占位
      if (uploading) {
        return (
          <div class={clsx(styles.image, styles.imageThumb)} title={props.file.name}>
            {preview}
            <div class={styles.overlay}>
              <span class={styles.spinner} />
            </div>
          </div>
        )
      }

      // 「上传失败」只显示状态，其余原因写在图片底部的渐变上
      const reason =
        errorText && errorText !== t('uploadFileStatusFailed') ? (
          <span class={styles.reason}>{errorText}</span>
        ) : null

      // 上传失败不可重试：保留缩略图，底部渐变显示原因
      if (failed && !retry) {
        return (
          <div
            class={clsx(styles.image, styles.imageThumb)}
            title={errorText}
            aria-label={errorText}
          >
            {preview ?? (
              <span class={styles.failedIcon}>
                <IconPhotoErrorFill20 />
              </span>
            )}
            {reason}
          </div>
        )
      }

      // 上传失败可重试：缩略图 + 红色描边 + 蒙层重试图标，原因在底部
      if (failed && retry) {
        const retryLabel = t('uploadRetry', { message: errorText ?? t('uploadFileStatusFailed') })
        return (
          <Tooltip content={retryLabel}>
            <button
              type="button"
              class={clsx(styles.image, styles.imageThumb, styles.retryImage)}
              aria-label={retryLabel}
              onClick={retry}
            >
              {preview}
              <div class={clsx(styles.overlay, styles.retryOverlay)}>
                <IconRefreshOutline16 />
              </div>
              {reason}
            </button>
          </Tooltip>
        )
      }

      // 正常态：链接到原件
      return linkValue ? (
        <a class={clsx(styles.image, styles.imageThumb)} {...linkValue} title={props.file.name}>
          {preview}
        </a>
      ) : (
        // 原件还没加载出来（极短暂）
        <div class={styles.image} />
      )
    }

    return (
      <FileCard
        name={props.file.name}
        size={props.file.size}
        status={uploading ? 'uploading' : failed ? 'error' : 'done'}
        error={errorText}
        onRetry={retry ?? undefined}
        link={linkValue}
      />
    )
  }
})
