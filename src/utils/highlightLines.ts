/**
 * 去掉代码末尾用于排版的一个换行，避免全屏行号多出一行空白。
 * 只影响展示，复制和下载仍使用原始代码。
 */
export const normalizeDisplayCode = (code: string) => {
  const normalized = code.replace(/\r\n?/g, '\n')
  return normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized
}

/**
 * 把 Prism 输出的 HTML 按换行拆成逐行片段。
 * 跨行的 token 会在行尾闭合、下一行开头重新打开，保证每行都是完整合法的 HTML。
 */
export const splitHighlightedHtml = (html: string) => {
  const lines: string[] = []
  const openTags: string[] = []
  let current = ''
  let index = 0

  while (index < html.length) {
    if (html[index] === '<') {
      const end = html.indexOf('>', index)
      if (end === -1) {
        current += html.slice(index)
        break
      }
      const tag = html.slice(index, end + 1)
      if (tag.startsWith('</')) {
        openTags.pop()
      } else if (tag.startsWith('<span')) {
        openTags.push(tag)
      }
      current += tag
      index = end + 1
      continue
    }

    const nextTag = html.indexOf('<', index)
    const text = html.slice(index, nextTag === -1 ? undefined : nextTag)
    const parts = text.split('\n')
    for (let part = 0; part < parts.length; part += 1) {
      if (part > 0) {
        current += '</span>'.repeat(openTags.length)
        lines.push(current)
        current = openTags.join('')
      }
      current += parts[part]
    }
    index = nextTag === -1 ? html.length : nextTag
  }

  current += '</span>'.repeat(openTags.length)
  lines.push(current)
  return lines
}
