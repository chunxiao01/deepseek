import { Fragment, defineComponent, h, type PropType, type VNode, type VNodeChild } from 'vue'
import type {
  BlockContent,
  DefinitionContent,
  List as ListNode,
  PhrasingContent,
  Table as TableNode,
} from 'mdast'
import CitationLink from '@/components/search/CitationLink.vue'
import CodeBlock from './CodeBlock.vue'
import ImageAsLink from './ImageAsLink.vue'
import InlineMath from './InlineMath.vue'
import Link from './Link.vue'
import MathBlock from './MathBlock.vue'

// 按 \n 拆行插 <br>：源文每个换行（含软换行）都渲染为视觉换行
const renderTextContent = (value: string, key: number): VNode => {
  const result: VNodeChild[] = []
  value.split(/\r?\n/).forEach((line, index) => {
    result.push(h('span', { key: `${index}s` }, line), h('br', { key: `${index}br` }))
  })
  result.pop()
  return h(Fragment, { key }, result)
}

const renderHtml = (value: string, key: number): VNodeChild => {
  if (/^<br\s*\/?>$/i.test(value)) {
    return h('br', { key })
  }
  return h('span', { key, class: 'ds-markdown-html' }, value)
}

const renderList = (node: ListNode, loading: boolean, key: number): VNode => {
  const ListTag = node.ordered ? 'ol' : 'ul'
  return h(
    ListTag,
    { key, start: node.ordered ? node.start || undefined : undefined },
    node.children.map((child, index) => {
      // GFM: task item 的 checked 为 boolean；普通 listItem 为 null
      const checked = child.checked
      const isTaskItem = typeof checked === 'boolean'
      return h('li', { key: index, class: isTaskItem ? 'ds-markdown-task-list-item' : undefined }, [
        // □ U+25A1 / ☑ U+2611
        isTaskItem
          ? h('span', { class: 'ds-markdown-task-checkbox' }, checked ? '☑  ' : '□  ')
          : null,
        renderBlockContent(child.children, loading),
      ])
    }),
  )
}

const renderTable = (node: TableNode, key: number): VNode => {
  const columnCount = node.children[0]?.children.length ?? 0
  const head = node.children[0]
  const rows = node.children.slice(1)
  return h('div', { key, class: 'markdown-table-wrapper' }, [
    h('table', [
      head
        ? h('thead', [
            h(
              'tr',
              head.children.map((cell, cellIndex) =>
                h('th', { key: cellIndex }, renderPhrasingContent(cell.children)),
              ),
            ),
          ])
        : null,
      rows.length > 0
        ? h(
            'tbody',
            rows.map((row, rowIndex) => {
              const curColumnCount = row.children.length || 0
              return h('tr', { key: rowIndex }, [
                ...row.children.map((cell, cellIndex) =>
                  h('td', { key: cellIndex }, renderPhrasingContent(cell.children)),
                ),
                // 补齐到列数
                ...Array.from({ length: columnCount - curColumnCount }).map((_, idx) =>
                  h('td', { key: `ptd_${idx}` }),
                ),
              ])
            }),
          )
        : null,
    ]),
  ])
}

const renderPhrasingContentItem = (node: PhrasingContent, key: number): VNodeChild => {
  switch (node.type) {
    case 'inlineMath':
      return h(InlineMath, { key, value: node.value })
    case 'break':
      return h('br', { key })
    case 'emphasis':
      return h('em', { key }, renderPhrasingContent(node.children))
    case 'image':
      return h(ImageAsLink, { key, node })
    case 'html':
      return renderHtml(node.value, key)
    case 'inlineCode':
      return h('code', { key }, node.value)
    case 'link':
      return h(Link, { key, node }, { default: () => renderPhrasingContent(node.children) })
    case 'strong':
      return h('strong', { key }, renderPhrasingContent(node.children))
    case 'text':
      return renderTextContent(node.value, key)
    case 'citation':
      return h(CitationLink, { key, source: node.source })
    default:
      // 删除线、脚注、引用式链接已在解析时换成文本
      return null
  }
}

const renderPhrasingContent = (nodes: PhrasingContent[]): VNodeChild[] =>
  nodes.map((node, index) => renderPhrasingContentItem(node, index))

const renderBlockContent = (
  nodes: Array<BlockContent | DefinitionContent>,
  loading: boolean,
): VNodeChild[] =>
  nodes.map((node, index) => {
    // Chromium 99 不支持 CSS :has()，直接按 AST 的后一个节点添加标记类。
    const followedByList = nodes[index + 1]?.type === 'list'
    switch (node.type) {
      case 'math':
        return h(MathBlock, { key: index, value: node.value })
      case 'thematicBreak':
        return h('hr', { key: index })
      case 'blockquote':
        return h('blockquote', { key: index }, renderBlockContent(node.children, loading))
      case 'html':
        return renderHtml(node.value, index)
      case 'heading':
        return node.children.length === 0
          ? null
          : h(
              `h${node.depth}`,
              {
                key: index,
                class: followedByList ? 'ds-markdown-followed-by-list' : undefined,
              },
              renderPhrasingContent(node.children),
            )
      case 'paragraph':
        return h(
          'p',
          {
            key: index,
            class: followedByList
              ? 'ds-markdown-paragraph ds-markdown-followed-by-list'
              : 'ds-markdown-paragraph',
          },
          renderPhrasingContent(node.children),
        )
      case 'code':
        return h(CodeBlock, {
          key: index,
          code: node.value,
          infostring: node.lang || 'text',
          loading,
        })
      case 'table':
        return renderTable(node, index)
      case 'list':
        return renderList(node, loading, index)
      default:
        // 脚注与定义已在解析时换成段落
        return null
    }
  })

/** 用 Vue `h()` 渲染 mdast 块级内容（纯 TS 辅助组件，不使用 JSX） */
export const MarkdownAstContent = defineComponent({
  name: 'MarkdownAstContent',
  props: {
    nodes: {
      type: Array as PropType<Array<BlockContent | DefinitionContent>>,
      required: true,
    },
    loading: { type: Boolean, default: false },
  },
  setup(props) {
    return () => renderBlockContent(props.nodes, props.loading)
  },
})
