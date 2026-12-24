import type { Image, Link as LinkNode } from 'mdast'
import { defineVue } from '../../lib/vue-compat.js'

const sanitizeUrl = (url: string) => {
  // 如果URL没有协议，添加默认的https协议
  if (url && !url.match(/^[a-zA-Z]+:\/\//) && !url.startsWith('mailto:')) {
    url = `https://${url}`
  }

  try {
    const parsedUrl = new URL(url)
    if (['http:', 'https:', 'mailto:'].includes(parsedUrl.protocol)) {
      return parsedUrl.toString()
    }
    return undefined
  } catch {
    return undefined
  }
}

export const Link = defineVue<{ node: LinkNode }>(['node'], (props, { slots }) => {
  return () => {
    // 页内锚点显示链接文字。
    if (props.node.url.startsWith('#')) {
      return slots.default?.()
    }

    // 邮件地址显示链接文字。
    if (props.node.url.startsWith('mailto:')) {
      return slots.default?.()
    }

    // URL 解析失败时 href 为空，链接文字仍可显示。
    const href = sanitizeUrl(props.node.url)

    return (
      <a href={href} title={props.node.title || undefined} target="_blank" rel="noreferrer">
        {slots.default?.()}
      </a>
    )
  }
})

/** Markdown 图片显示为指向图片地址的链接 */
export const ImageAsLink = defineVue<{ node: Image }>(['node'], (props) => {
  return () => {
    const url = sanitizeUrl(props.node.url)
    return (
      <a href={url} title={props.node.title ?? ''} target="_blank" rel="noreferrer">
        {url}
      </a>
    )
  }
})
