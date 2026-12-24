import clsx from 'clsx'
import { defineVue } from '../../lib/vue-compat.js'
import type { Source } from '../../services/chat/view.js'
import { formatDate } from '../../utils/format.js'
import { SiteLogo } from './SiteLogo.js'
import styles from './SourceCard.module.css'

/** 显示为 YYYY/MM/DD；无法解析的日期原样显示 */
const formatPublishedAt = (value: string | null) => (value ? (formatDate(value, '/') ?? value) : '')

/**
 * 搜索结果卡片：站点图标与名称、日期、标题、摘要。
 * 元数据缺失时省略摘要，图标使用链接图标兜底。
 */
export const SourceCard = defineVue<{ source: Source; className?: string }>(
  ['source', 'className'],
  (props) => () => {
    const date = formatPublishedAt(props.source.publishedAt)
    return (
      <a class={styles.anchor} href={props.source.url} target="_blank" rel="noreferrer">
        <div class={clsx(styles.card, props.className)}>
          <div class={styles.meta}>
            <SiteLogo url={props.source.siteIcon} className={styles.siteIcon} />
            {props.source.siteName ? (
              <span class={styles.siteName}>{props.source.siteName}</span>
            ) : null}
            {props.source.siteName && date ? <span class={styles.divider} /> : null}
            {date ? <span class={styles.date}>{date}</span> : null}
          </div>
          <div class={styles.title}>{props.source.title}</div>
          {props.source.snippet ? <div class={styles.snippet}>{props.source.snippet}</div> : null}
        </div>
      </a>
    )
  }
)
