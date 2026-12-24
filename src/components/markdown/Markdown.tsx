import clsx from 'clsx'
import { defineVue, useMemo } from '../../lib/vue-compat.js'
import type { Source } from '../../services/chat/view.js'
import { toMdAst } from '../../services/markdown/parse.js'
import { useScrollToBottom } from '../messages/scrollContext.js'
import { MarkdownAstRenderer } from './MarkdownAstRenderer.js'
import { useThrottleMarkdownRender } from './useThrottleMarkdownRender.js'
import './markdown.css'
import './highlight.css'

/**
 * 渲染链路：节流 → 解析 AST → 渲染。
 * 传入 sources 时把正文里的 [citation:N] 渲染为角标。
 */
export const Markdown = defineVue<{
  content: string
  loading: boolean
  cacheKey: string
  className?: string
  disableLink: boolean
  sources?: Source[]
}>(
  ['content', 'loading', 'cacheKey', 'className', 'disableLink', 'sources'],
  (props, { attrs }) => {
    const scrollToBottom = useScrollToBottom()
    const throttledMarkdown = useThrottleMarkdownRender(
      () => props.content,
      () => props.loading
    )
    const ast = useMemo(
      () =>
        throttledMarkdown.value
          ? toMdAst(throttledMarkdown.value, { sources: props.sources, disableLink: props.disableLink })
          : null,
      [throttledMarkdown, props.sources, props.disableLink]
    )
    return () =>
      ast.value ? (
        <MarkdownAstRenderer
          key={props.cacheKey}
          className={clsx(props.className, attrs.class as string | undefined)}
          ast={ast.value}
          loading={props.loading}
          onUpdate={scrollToBottom}
        />
      ) : null
  }
)
