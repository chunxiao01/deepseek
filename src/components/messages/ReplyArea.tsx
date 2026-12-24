import { useTranslate } from '../../i18n/index.js'
import clsx from 'clsx'
import {
  defineVue,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from '../../lib/vue-compat.js'
import type { Ref } from 'vue'
import {
  IconBrowseOutline16,
  IconBrowseWarningOutline16,
  IconChevronDownOutline14,
  IconChevronRightOutline14,
  IconCheckedOutline14,
  IconCloseFill14,
  IconLinkOutline16,
  IconRightUpOutline14,
  IconSearchOutline16,
  IconSearchWarningOutline16,
  IconThinkOutline16,
} from '../base/icons.js'
import type { AssistantMessage } from '../../services/chat/types.js'
import {
  getAreaTitle,
  isDeepSearchKind,
  isImageSearchKind,
  type FindStep,
  type OpenStep,
  type PageItem,
  type ReadLinkStep,
  type ReplyView,
  type SearchStep,
  type Source,
  type Step,
} from '../../services/chat/view.js'
import { Tooltip } from '../base/Tooltip.js'
import { Markdown } from '../markdown/Markdown.js'
import { SiteThumbnails } from '../search/SiteLogo.js'
import { toggleSearchPanel, useSearchPanel } from '../search/searchPanelState.js'
import styles from './ReplyArea.module.css'
import './thinking.markdown.css'

/** 进行中时每秒刷新，用于思考用时与搜索词轮播 */
const useTicker = (active: Ref<boolean>, interval: number) => {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!active.value) {
      return
    }
    const timer = setInterval(() => setTick((value) => value + 1), interval)
    return () => clearInterval(timer)
  }, [active, interval])
  return tick
}

/**
 * 思考与工具步骤的时间线：
 * 开启深度思考时带可折叠的标题（正在思考 / 正在搜索 / 正在浏览网页 / 已思考（用时 N 秒））；
 * 未开启时只有工具步骤（如普通搜索的「已阅读 N 个网页」）。
 */
export const ReplyArea = defineVue<{
  message: AssistantMessage
  view: ReplyView
  streaming: boolean
  hasResponse: boolean
}>(
  ['message', 'view', 'streaming', 'hasResponse'],
  (props) => {
    const t = useTranslate()
    const [open, setOpen] = useState(true)
    const titleActive = useMemo(
      () => props.streaming && !props.hasResponse,
      [props.streaming, props.hasResponse]
    )
    const tick = useTicker(titleActive, 1000)

    return () => {
      const view = props.view
      const message = props.message
      const streaming = props.streaming
      // 每秒 tick 触发重渲染，让 getAreaTitle 内的 Date.now() 更新时间。
      const currentTick = tick.value
      void currentTick
      if (view.steps.length === 0 && !(message.thinking && streaming)) {
        return null
      }
      // 未记录请求开关时，按是否有思考内容显示标题。
      const thinking = message.thinking ?? view.steps.some((step) => step.type === 'thinking')
      const title = thinking
        ? (() => {
            // getAreaTitle 内部使用非响应式 translate，调用 t 订阅语言切换。
            const fallback = t('messageThinking')
            return getAreaTitle(view, streaming, Date.now(), props.hasResponse) || fallback
          })()
        : null
      const stopped = !streaming && !props.hasResponse
      return (
        <div class={styles.area}>
          {title ? (
            <div class={styles.title} onClick={() => setOpen((value) => !value)}>
              <span class={clsx(styles.titleIcon, stopped && styles.stoppedIcon)}>
                <IconThinkOutline16 />
              </span>
              <span class={clsx(styles.titleText, titleActive.value && styles.shimmer)}>
                {title}
              </span>
              {open.value ? <IconChevronDownOutline14 /> : <IconChevronRightOutline14 />}
            </div>
          ) : null}
          {open.value || !title ? (
            <div class={styles.steps}>
              {view.steps.map((step, index) => (
                <StepItem
                  key={stepKey(step, index)}
                  step={step}
                  message={message}
                  sources={view.sources}
                  streaming={streaming}
                  isLast={index === view.steps.length - 1}
                />
              ))}
            </div>
          ) : null}
        </div>
      )
    }
  }
)

const stepKey = (step: Step, index: number) =>
  step.type === 'thinking' || step.type === 'text' || step.type === 'search'
    ? step.key
    : `${step.type}-${index}`

const StepItem = defineVue<{
  step: Step
  message: AssistantMessage
  sources: Source[]
  streaming: boolean
  isLast: boolean
}>(['step', 'message', 'sources', 'streaming', 'isLast'], (props) => {
  return () => {
    const step = props.step
    switch (step.type) {
      case 'thinking': {
        const lastBlock = step.blocks.at(-1)
        const thinking =
          props.streaming && lastBlock?.startedAt !== undefined && lastBlock.endedAt === undefined
        return (
          <ContentItem isLast={props.isLast} active={thinking}>
            <Markdown
              content={step.blocks.map((block) => block.thinking).join('')}
              loading={thinking}
              cacheKey={`${props.message.id}-${step.key}`}
              disableLink
            />
          </ContentItem>
        )
      }
      case 'text':
        return (
          <ContentItem isLast={props.isLast} active={false}>
            <Markdown
              content={step.markdown}
              loading={props.streaming && props.isLast}
              cacheKey={`${props.message.id}-${step.key}`}
              disableLink={false}
              sources={props.sources}
            />
          </ContentItem>
        )
      case 'search':
        return (
          <SearchRow
            step={step}
            message={props.message}
            streaming={props.streaming}
            isLast={props.isLast}
          />
        )
      case 'open':
        return <OpenRow step={step} sources={props.sources} isLast={props.isLast} />
      case 'find':
        return <FindRow step={step} isLast={props.isLast} />
      case 'read_link':
        return <ReadLinkRow step={step} isLast={props.isLast} />
      default:
        return null
    }
  }
})

/** 思考或过程性文字：左侧圆点 + 竖线，小号 markdown */
const ContentItem = defineVue<{ active: boolean; isLast: boolean }>(
  ['active', 'isLast'],
  (props, { slots }) => () => (
    <div class={clsx(styles.content, 'ds-think-content', props.isLast && styles.lastItem)}>
      <span class={styles.dot}>
        <span class={clsx(styles.dotInner, !props.active && styles.inactive)} />
      </span>
      {slots.default?.()}
    </div>
  )
)

/** 搜索：普通搜索为「已阅读 N 个网页」，边想边搜为「搜索到 N 个网页」，点击打开搜索结果 */
const SearchRow = defineVue<{
  step: SearchStep
  message: AssistantMessage
  streaming: boolean
  isLast: boolean
}>(['step', 'message', 'streaming', 'isLast'], (props) => {
  const t = useTranslate()
  const entry = useSearchPanel((state) => state.entry)
  const active = useMemo(
    () => props.step.status === 'wip' && props.step.queries.length > 1,
    [props.step]
  )
  const tick = useTicker(active, 2000)
  return () => {
    const step = props.step
    const wip = step.status === 'wip'
    const count = step.results.length
    const clickable = !wip && count > 0
    const panelEntry = `${props.message.id}-search-${step.key}`
    const failed = step.status === 'failed'
    const interrupted = failed && !props.streaming && props.message.status === 'stopped'

    let body: ReactNode
    if (wip) {
      body =
        step.queries.length > 0 ? (
          <>
            <span class={styles.prefix}>{t('toolSearchIntro')}</span>
            <span class={styles.query} key={tick.value}>
              {step.queries[tick.value % step.queries.length]}
            </span>
          </>
        ) : (
          <span>{t(isImageSearchKind(step.kind) ? 'imageSearching' : 'messageSearching')}</span>
        )
    } else if (interrupted) {
      body = <span>{t('searchStopped')}</span>
    } else if (failed) {
      body = <span>{t('toolSearchFail')}</span>
    } else if (count === 0) {
      body = (
        <span>
          {t(isDeepSearchKind(step.kind) ? 'toolSearchNoResult' : 'messageSearchNoResult')}
        </span>
      )
    } else {
      const text = t(
        isDeepSearchKind(step.kind)
          ? count === 1
            ? 'toolSearch1Result'
            : 'toolSearchResults'
          : count === 1
            ? 'messageSearchResult'
            : 'messageSearchResults',
        { count }
      )
      body = (
        <>
          <span class={styles.summary}>{text}</span>
          <SiteThumbnails sources={step.results} />
        </>
      )
    }
    return (
      <div
        class={clsx(
          styles.row,
          !props.isLast && styles.withLine,
          clickable && styles.clickable,
          entry.value === panelEntry && styles.active
        )}
        onClick={clickable ? () => toggleSearchPanel(panelEntry, step.results) : undefined}
      >
        <span class={styles.rowIcon}>
          {failed ? <IconSearchWarningOutline16 /> : <IconSearchOutline16 />}
        </span>
        {body}
      </div>
    )
  }
})

/** 工具行外壳：左侧图标，右侧可换行的内容 */
const ToolRow = defineVue<{ icon: ReactNode; isLast: boolean }>(
  ['icon', 'isLast'],
  (props, { slots }) => () => (
    <div class={clsx(styles.tool, !props.isLast && styles.withLine)}>
      <span class={clsx(styles.rowIcon, styles.toolIcon)}>{props.icon}</span>
      <div class={styles.toolBody}>{slots.default?.()}</div>
    </div>
  )
)

const PageLink = defineVue<{ page: PageItem; failedTip?: string }>(
  ['page', 'failedTip'],
  (props) => () => (
    <span
      class={clsx(
        styles.page,
        props.page.status === 'failed' || !props.page.url ? styles.pageFailed : styles.pageDone
      )}
    >
      {props.page.status === 'failed' ? (
        <Tooltip content={props.failedTip}>
          <span class={styles.pageText}>{props.page.title}</span>
        </Tooltip>
      ) : (
        <a class={styles.pageText} href={props.page.url} target="_blank" rel="noreferrer">
          {props.page.title}
        </a>
      )}
      <span class={styles.pageIcon}>
        <IconRightUpOutline14 />
      </span>
    </span>
  )
)

/** 边想边搜打开的网页：「浏览 N 个页面」+ 最多 5 个页面 */
const OpenRow = defineVue<{
  step: OpenStep
  sources: Source[]
  isLast: boolean
}>(['step', 'sources', 'isLast'], (props) => {
  const t = useTranslate()
  return () => {
    const step = props.step
    const allFailed = step.pages.every((page) => page.status === 'failed')
    const count = step.pages.length
    const intro = t(count === 1 ? 'toolOpenOneIntro' : 'toolOpensIntro', { count })
    const panelEntry = `open-${step.pages[0]?.id}`
    return (
      <ToolRow
        icon={allFailed ? <IconBrowseWarningOutline16 /> : <IconBrowseOutline16 />}
        isLast={props.isLast}
      >
        {allFailed ? (
          t('toolOpenFail')
        ) : (
          <>
            <span class={styles.intro}>{intro}</span>
            {step.pages.slice(0, 5).map((page) => (
              <PageLink key={page.id} page={page} failedTip={t('toolOpenFailTooltip')} />
            ))}
            {count > 5 ? (
              <span
                class={styles.chip}
                onClick={() =>
                  toggleSearchPanel(
                    panelEntry,
                    props.sources.filter((source) =>
                      step.pages.some((page) => page.url === source.url)
                    )
                  )
                }
              >
                {t('toolOpenViewAll')}
              </span>
            ) : null}
          </>
        )}
      </ToolRow>
    )
  }
})

/** 边想边搜的页内查找：「查找关键词」+ 关键词标签 */
const FindRow = defineVue<{ step: FindStep; isLast: boolean }>(
  ['step', 'isLast'],
  (props) => {
    const t = useTranslate()
    return () => {
      const step = props.step
      const allFailed = step.patterns.every((item) => item.status === 'failed')
      return (
        <ToolRow
          icon={allFailed ? <IconBrowseWarningOutline16 /> : <IconBrowseOutline16 />}
          isLast={props.isLast}
        >
          {allFailed ? (
            t('toolFindFail')
          ) : (
            <>
              <span class={styles.intro}>{t('toolFindIntro')}</span>
              {step.patterns.map((item) => (
                <Tooltip
                  key={item.id}
                  content={item.status === 'failed' ? t('toolFindFailTooltip') : null}
                >
                  <span class={clsx(styles.chip, item.status === 'failed' && styles.chipFailed)}>
                    {item.status === 'wip' ? null : (
                      <span class={styles.chipIcon}>
                        {item.status === 'failed' ? <IconCloseFill14 /> : <IconCheckedOutline14 />}
                      </span>
                    )}
                    <span class={styles.chipText}>{item.pattern}</span>
                  </span>
                </Tooltip>
              ))}
            </>
          )}
        </ToolRow>
      )
    }
  }
)

/** 阅读用户消息中的链接：视图只保留仍在读取的链接。 */
const ReadLinkRow = defineVue<{ step: ReadLinkStep; isLast: boolean }>(
  ['step', 'isLast'],
  (props) => {
    const t = useTranslate()
    return () => (
      <ToolRow icon={<IconLinkOutline16 />} isLast={props.isLast}>
        <span class={clsx(styles.intro, styles.shimmer)}>{t('readingLink')}</span>
        {props.step.links.map((link) => (
          <PageLink key={link.id} page={link} />
        ))}
      </ToolRow>
    )
  }
)
