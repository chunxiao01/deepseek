import { getVisibleMessages } from './branches.js'
import { getReplyText } from './reply.js'
import type { Session } from './types.js'

/** 把当前可见分支整理成适合系统分享/剪贴板的纯文本对话。 */
export const formatSessionShareText = (session: Session): string => {
  const lines: string[] = []
  const title = session.title?.trim()
  if (title) {
    lines.push(title, '')
  }
  for (const message of getVisibleMessages(session)) {
    if (message.role === 'user') {
      if (message.content.trim()) {
        lines.push(`我：${message.content.trim()}`, '')
      }
    } else {
      const text = getReplyText(message).trim()
      if (text) {
        lines.push(`DeepSeek：${text}`, '')
      }
    }
  }
  return lines.join('\n').trim()
}
