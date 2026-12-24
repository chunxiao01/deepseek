import { h } from 'vue'
import clsx from 'clsx'
import type {
  BlockContent,
  DefinitionContent,
  List as ListNode,
  PhrasingContent,
  Root,
  Table as TableNode,
} from 'mdast'
import {
  defineVue,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from '../../lib/vue-compat.js'
import { CitationLink } from '../search/CitationLink.js'
import { CodeBlock } from './CodeBlock.js'
import { ImageAsLink, Link } from './Link.js'
import { InlineMath, MathBlock } from './MathFormula.js'

const Html = defineVue<{ value: string }>(['value'], (props) => {
  return () => {
    if (/^<br\s*\/?>$/i.test(props.value)) {
      return <br />
    }
    return <span class="ds-markdown-html">{props.value}</span>
  }
})

const List = defineVue<{ node: ListNode; loading: boolean }>(['node', 'loading'], (props) => {
  return () => {
    const ListTag = props.node.ordered ? 'ol' : 'ul'
    return (
      <ListTag start={props.node.ordered ? props.node.start || undefined : undefined}>
        {props.node.children.map((child, index) => {
          // GFM: task item 的 checked 为 boolean；普通 listItem 为 null
          const checked = child.checked
          const isTaskItem = typeof checked === 'boolean'
          return (
            <li key={index} class={isTaskItem ? 'ds-markdown-task-list-item' : undefined}>
              {isTaskItem ? (
                // □ U+25A1 / ☑ U+2611
                <span class="ds-markdown-task-checkbox">{checked ? '☑  ' : '□  '}</span>
              ) : null}
              <MarkdownBlockContentOrDefinitionContent nodes={child.children} loading={props.loading} />
            </li>
          )
        })}
      </ListTag>
    )
  }
})

const Table = defineVue<{ node: TableNode }>(['node'], (props) => {
  return () => {
    const columnCount = props.node.children[0]?.children.length ?? 0
    const head = props.node.children[0]
    const rows = props.node.children.slice(1)
    return (
      <div class="markdown-table-wrapper">
        <table>
          {head ? (
            <thead>
              <tr>
                {head.children.map((cell, cellIndex) => {
                  return (
                    <th key={cellIndex}>
                      <MarkdownPhrasingContent nodes={cell.children} />
                    </th>
                  )
                })}
              </tr>
            </thead>
          ) : null}
          {rows.length > 0 ? (
            <tbody>
              {rows.map((row, rowIndex) => {
                const curColumnCount = row.children.length || 0
                return (
                  <tr key={rowIndex}>
                    {row.children.map((cell, cellIndex) => {
                      return (
                        <td key={cellIndex}>
                          <MarkdownPhrasingContent nodes={cell.children} />
                        </td>
                      )
                    })}
                    {/* 补齐到列数 */}
                    {Array.from({ length: columnCount - curColumnCount }).map((_, idx) => (
                      <td key={`ptd_${idx}`} />
                    ))}
                  </tr>
                )
              })}
            </tbody>
          ) : null}
        </table>
      </div>
    )
  }
})

const MarkdownPhrasingContent = defineVue<{ nodes: PhrasingContent[] }>(['nodes'], (props) => {
  return () => (
    <>
      {props.nodes.map((node, index) => {
        return <MarkdownPhrasingContentItem key={index} node={node} />
      })}
    </>
  )
})

const MarkdownPhrasingContentItem = defineVue<{ node: PhrasingContent }>(['node'], (props) => {
  return () => {
    const node = props.node
    switch (node.type) {
      case 'inlineMath':
        return <InlineMath value={node.value} />
      case 'break':
        return <br />
      case 'emphasis':
        return (
          <em>
            <MarkdownPhrasingContent nodes={node.children} />
          </em>
        )
      case 'image':
        return <ImageAsLink node={node} />
      case 'html':
        return <Html value={node.value} />
      case 'inlineCode':
        return <code>{node.value}</code>
      case 'link':
        return (
          <Link node={node}>
            <MarkdownPhrasingContent nodes={node.children} />
          </Link>
        )
      case 'strong':
        return (
          <strong>
            <MarkdownPhrasingContent nodes={node.children} />
          </strong>
        )
      case 'text':
        return <TextContent children={node.value} />
      case 'citation':
        return <CitationLink source={node.source} />
      default:
        // 删除线、脚注、引用式链接已在解析时换成文本
        return null
    }
  }
})

// 按 \n 拆行插 <br>：源文每个换行（含软换行）都渲染为视觉换行
const TextContent = defineVue<{ children: string }>(['children'], (props) => {
  return () => {
    const result: ReactNode[] = []
    props.children.split(/\r?\n/).forEach((line, index) => {
      result.push(<span key={index + 's'}>{line}</span>, <br key={index + 'br'} />)
    })
    result.pop()
    return result
  }
})

const MarkdownBlockContentOrDefinitionContent = defineVue<{
  nodes: Array<BlockContent | DefinitionContent>
  loading: boolean
}>(['nodes', 'loading'], (props) => {
  return () =>
    props.nodes.map((node, index) => {
      switch (node.type) {
        case 'math':
          return <MathBlock key={index} value={node.value} />
        case 'thematicBreak':
          return <hr key={index} />
        case 'blockquote':
          return (
            <blockquote key={index}>
              <MarkdownBlockContentOrDefinitionContent nodes={node.children} loading={props.loading} />
            </blockquote>
          )
        case 'html':
          return <Html key={index} value={node.value} />
        case 'heading':
          return node.children.length === 0
            ? null
            : h(
                `h${node.depth}`,
                { key: index },
                <MarkdownPhrasingContent nodes={node.children} />
              )
        case 'paragraph':
          return (
            <p key={index} class="ds-markdown-paragraph">
              <MarkdownPhrasingContent nodes={node.children} />
            </p>
          )
        case 'code':
          return (
            <CodeBlock
              key={index}
              code={node.value}
              infostring={node.lang || 'text'}
              loading={props.loading}
            />
          )
        case 'table':
          return <Table node={node} key={index} />
        case 'list':
          return <List key={index} node={node} loading={props.loading} />
        default:
          // 脚注与定义已在解析时换成段落
          return null
      }
    })
})

export const MarkdownAstRenderer = defineVue<{
  ast: Root
  className?: string
  loading?: boolean
  /**
   * layoutEffect 之后触发 -> 进行页面滚动
   */
  onUpdate: () => void
}>(['ast', 'className', 'loading', 'onUpdate'], (props, { attrs }) => {
  const onUpdateRef = useRef<() => void>(() => 0)
  onUpdateRef.current = props.onUpdate
  const astChildren = useMemo(() => props.ast.children, [props.ast])
  useLayoutEffect(() => {
    onUpdateRef.current()
  }, [astChildren])

  const rendered = useMemo(
    () => (
      <div class={clsx('ds-markdown', props.className, attrs.class as string | undefined)}>
        {/* 解析器在根节点下产出块级内容。 */}
        <MarkdownBlockContentOrDefinitionContent
          nodes={props.ast.children as Array<BlockContent | DefinitionContent>}
          loading={props.loading ?? false}
        />
      </div>
    ),
    [props.className, props.ast.children, props.loading]
  )

  return () => {
    onUpdateRef.current = props.onUpdate
    return rendered.value
  }
})
