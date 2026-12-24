import { defineVue } from '../../lib/vue-compat.js'
import { isTranslationKey, useTranslate } from '../../i18n/index.js'
import { formatTokenCount } from '../../services/chat/tokens.js'
import type { CompactError } from '../../services/chat/store.js'
import { formatDate } from '../../utils/format.js'
import { Button } from '../base/Button.js'
import { IconLoadingOutline16, IconWarningOutline16 } from '../base/icons.js'
import { Markdown } from '../markdown/Markdown.js'
import { CopyButton } from './CopyButton.js'
import styles from './CompactionMessage.module.css'

/**
 * 压缩摘要气泡：与助手消息同列展示，但不参与消息树和归档导出。
 * 生成中显示进度与停止按钮，失败时显示原因和重试。
 */
export const CompactionMessage = defineVue<{
  status: 'done' | 'pending' | 'error'
  summary?: string
  createdAt?: number
  rounds?: number
  beforeTokens?: number
  afterTokens?: number
  error?: CompactError
  onRetry?: () => void
  onStop?: () => void
}>(
  [
    'status',
    'summary',
    'createdAt',
    'rounds',
    'beforeTokens',
    'afterTokens',
    'error',
    'onRetry',
    'onStop',
  ],
  (props) => {
    const t = useTranslate()
    return () => {
      const status = props.status
      const summary = props.summary
      const createdAt = props.createdAt
      const rounds = props.rounds ?? 0
      const beforeTokens = props.beforeTokens ?? 0
      const afterTokens = props.afterTokens ?? 0
      const error = props.error
      const title =
        status === 'pending'
          ? t('compactRunning')
          : status === 'error'
            ? t('compactFailed')
            : t('compactDone')
      const date = createdAt ? formatDate(createdAt) : null
      const errorText =
        error && error.localMessage && isTranslationKey(error.localMessage.key)
          ? t(error.localMessage.key, error.localMessage.params)
          : (error?.message ?? '')

      return (
        <div class={styles.message}>
          <div class={styles.card}>
            <div class={styles.header}>
              <span class={styles.badge}>{t('compactLabel')}</span>
              <span class={styles.title}>{title}</span>
              {date ? (
                <time class={styles.time} datetime={new Date(createdAt ?? 0).toISOString()}>
                  {date}
                </time>
              ) : null}
            </div>
            {status === 'done' ? (
              summary ? (
                <>
                  <div class={styles.meta}>
                    {t('compactSummaryMeta', {
                      rounds,
                      before: formatTokenCount(beforeTokens),
                      after: formatTokenCount(afterTokens),
                    })}
                  </div>
                  <Markdown
                    class={styles.summary}
                    content={summary}
                    loading={false}
                    cacheKey={`compaction-${createdAt ?? 'done'}`}
                    disableLink={false}
                  />
                  <div class={styles.actions}>
                    <CopyButton text={summary} />
                  </div>
                </>
              ) : null
            ) : status === 'pending' ? (
              <div class={styles.body}>
                <span class={styles.spinner}>
                  <IconLoadingOutline16 />
                </span>
                <span>{t('compactRunningDescription', { count: rounds })}</span>
                {props.onStop ? (
                  <Button
                    variant="outlined"
                    size="s"
                    class={styles.stop}
                    onClick={props.onStop}
                  >
                    {t('compactStop')}
                  </Button>
                ) : null}
              </div>
            ) : (
              <>
                <div class={styles.errorRow}>
                  <IconWarningOutline16 />
                  <span>{errorText || t('compactFailed')}</span>
                </div>
                {props.onRetry && error?.retryable ? (
                  <div class={styles.actions}>
                    <Button variant="outlined" size="s" onClick={props.onRetry}>
                      {t('retry')}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      )
    }
  }
)
