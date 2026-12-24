import clsx from 'clsx'
import { computed } from 'vue'
import { useTranslate } from '../../i18n/index.js'
import { defineVue } from '../../lib/vue-compat.js'
import { useUploads, type UploadTask } from '../../services/attachments.js'
import type { DraftAttachment } from '../../services/chat/drafts.js'
import { IconCloseFill14, IconRefreshOutline16 } from '../base/icons.js'
import { Tooltip } from '../base/Tooltip.js'
import { FileCard } from '../files/FileCard.js'
import { useFileView } from '../files/useFileView.js'
import styles from './ChatInput.module.css'

const UPLOADING: UploadTask = { status: 'uploading' }

/** 列表只随草稿附件变化更新；每张卡片独立订阅自己的上传状态。 */
export const DraftAttachments = defineVue<{
  items: DraftAttachment[]
  onRetry: (id: string) => void
  onRemove: (id: string) => void
}>(
  ['items', 'onRetry', 'onRemove'],
  (props) => () => {
    if (props.items.length === 0) {
      return null
    }
    return (
      <div class={styles.attachments}>
        {props.items.map((item) => (
          <AttachmentItem
            key={item.id}
            item={item}
            onRetry={() => props.onRetry(item.id)}
            onRemove={() => props.onRemove(item.id)}
          />
        ))}
      </div>
    )
  }
)

/** 输入框里的文件：图片显示缩略图，其余显示文件卡片 */
const AttachmentItem = defineVue<{
  item: DraftAttachment
  onRetry: () => void
  onRemove: () => void
}>(
  ['item', 'onRetry', 'onRemove'],
  (props) => {
    const t = useTranslate()
    const { image, url, link } = useFileView(props.item.file, props.item.file.name)
    const task = useUploads((state) => state.tasks[props.item.id] ?? UPLOADING)
    const status = computed(() => task.value.status)
    const error = computed(() => {
      const current = task.value
      return current.status === 'error' ? t(current.error.key, current.error.params) : undefined
    })
    // 过大、格式不支持等重试无效的失败只提示原因，需删除后再发送
    const retry = computed(() => {
      const current = task.value
      return current.status === 'error' && current.retryable ? props.onRetry : undefined
    })
    const failed = computed(() => status.value === 'error')
    const retryLabel = computed(() =>
      t('uploadRetry', { message: error.value ?? t('uploadFileStatusFailed') })
    )
    // 「上传失败」只显示重试图标，其余原因写在图片上：可重试时在图标下方，不可重试时贴底
    const showReason = computed(
      () => failed.value && error.value !== undefined && error.value !== t('uploadFileStatusFailed')
    )
    const renderPreview = () =>
      url.value ? <img src={url.value} alt={props.item.file.name} /> : null

    return () =>
      image.value && url.value !== null ? (
        <div
          class={clsx(styles.attachment, failed.value && styles.attachmentFailed)}
          title={error.value ?? props.item.file.name}
        >
          {link.value && status.value === 'done' ? (
            <a {...link.value}>{renderPreview()}</a>
          ) : (
            renderPreview()
          )}
          {status.value === 'uploading' ? <div class={styles.uploading} /> : null}
          {failed.value && retry.value ? (
            <Tooltip content={retryLabel.value}>
              <button
                type="button"
                class={styles.failed}
                aria-label={retryLabel.value}
                onClick={retry.value}
              >
                <IconRefreshOutline16 />
                {showReason.value ? (
                  <span class={styles.failedReason}>{error.value}</span>
                ) : null}
              </button>
            </Tooltip>
          ) : null}
          {failed.value && !retry.value ? (
            <div class={clsx(styles.failed, styles.failedStatic)} aria-label={error.value}>
              {showReason.value ? <span class={styles.failedReason}>{error.value}</span> : null}
            </div>
          ) : null}
          <button
            type="button"
            class={clsx(
              styles.remove,
              failed.value && !retry.value && styles.invalidRemove
            )}
            aria-label={t('delete')}
            onClick={props.onRemove}
          >
            <IconCloseFill14 />
          </button>
        </div>
      ) : (
        <FileCard
          name={props.item.file.name}
          size={props.item.file.size}
          status={status.value}
          link={link.value}
          error={error.value}
          onRetry={retry.value}
          onRemove={props.onRemove}
        />
      )
  }
)
