import type { TranslationMessage } from '@/i18n'
import type { ApiErrorKind } from '@/services/api/client'
import type {
  ChatModel,
  MessageUsage,
  ServerToolBlock,
  StopDetails,
  StopReason,
  TextCitation,
} from '@/services/api/types'

/**
 * 消息附件。id 是本地标识（IndexedDB files 表的主键，原件按它存储，所有引用同一 id 的消息共用一份），
 * 导入的附件沿用导出产物里的文件 ID；本地没有原件的附件只展示文件名，不进入请求。
 * serverId 是 Files API 返回的 file_id，导入的数据或尚未上传成功的文件为 null，发送前补传。
 */
export type FileAttachment = {
  id: string
  serverId: string | null
  /** 当前 serverId 对应的上传图片已确认符合长边限制。旧记录缺少此字段。 */
  imageSizeChecked?: boolean
  name: string
  size: number
  /** 附件类别；导入时沿用归档的 is_image，不由 MIME 识别结果决定。 */
  isImage: boolean
  /** 具体 MIME；导入时没有原件或无法识别的为空字符串，不影响图片身份。 */
  mimeType: string
}

/** 本地消息的分支关系；字段缺省时按线性消息列表处理。 */
type MessageBranch = {
  parentId?: string | null
  /** 当前选中的下一条消息；切换版本时保留每条分支原有的选择。 */
  selectedChildId?: string
}

export type UserMessage = MessageBranch & {
  id: string
  role: 'user'
  content: string
  files: FileAttachment[]
  createdAt: number
}

/** 思考块：thinking_delta 累积，签名随 signature_delta 到达；历史轮次的思考服务端会丢弃，不回传 */
export type ThinkingPart = {
  type: 'thinking'
  thinking: string
  signature?: string
  /** content_block_start 的时间；没有事件时间的历史块缺省 */
  startedAt?: number
  /** content_block_stop（或回复结束）的时间 */
  endedAt?: number
  /** 仅有耗时、没有事件时间时保存秒数。 */
  elapsedSeconds?: number
}

/** 文本块：text_delta 累积，citations_delta 追加引用 */
export type TextPart = {
  type: 'text'
  text: string
  citations?: TextCitation[]
  /** 服务端提示文案，仅用于展示，不作为模型回答参与上下文或续写。 */
  isTemplate?: boolean
}

/** 服务端工具调用与结果块按协议原样保存；历史请求只回传 read_link 调用与结果 */
export type ReplyBlock = ThinkingPart | TextPart | ServerToolBlock

/**
 * pending：已发出请求，还没收到事件；streaming：正在接收；
 * done：收到 message_stop；stopped：用户停止或页面关闭；error：请求或流出错
 */
export type ReplyStatus = 'pending' | 'streaming' | 'done' | 'stopped' | 'error'

/** 单次请求的用量记录；requestedAt 仅用于按高峰/空闲时段估算本轮费用。 */
export type MessageUsageRecord = MessageUsage & { requestedAt?: number }

/** 单次模型请求的计时；续写时按请求追加。 */
export type MessageRequestTiming = {
  /** 真正发出请求的时间 */
  startedAt: number
  /** 首次收到模型内容块的时间 */
  firstTokenAt?: number
  /** 流结束、停止或出错的时间 */
  finishedAt?: number
  /** 本次请求的最终输出 token 数 */
  outputTokens?: number
}

/** 本轮服务端工具调用；与 server_tool_use 块按 id 对应。 */
export type MessageToolTiming = {
  id: string
  startedAt: number
  finishedAt?: number
}

export type MessageFeedback = 'like' | 'dislike'

export type AssistantMessage = MessageBranch & {
  id: string
  role: 'assistant'
  createdAt: number
  /** 未记录模型时为 null，续写使用当前默认模型。 */
  model: ChatModel | null
  /** 请求时是否开启深度思考 */
  thinking?: boolean
  /** 请求时的思考强度档位；缺省时续写使用当前设置或服务端默认值。 */
  reasoningEffort?: string
  /** 请求时是否声明 deepseek_web_search；关闭时仍声明 deepseek_read_url */
  search?: boolean
  /** 本轮请求的系统信息快照；各回答版本独立保存，续写沿用。历史消息中缺省的快照保持为空。 */
  latestReminder?: string
  /** 是否允许作为续写前缀；仍需满足回复状态与内容限制。 */
  prefix: boolean
  status: ReplyStatus
  /** 可识别的内容块按接收顺序排列；续写产生的块追加在已有块之后 */
  blocks: ReplyBlock[]
  stopReason?: StopReason
  stopDetails?: StopDetails
  /** 最近一次请求的用量，续写后更新 */
  usage?: MessageUsage
  /** 每次请求保存的用量（续写时追加，不覆盖之前请求）；旧消息可能只有 usage。 */
  usageHistory?: MessageUsageRecord[]
  /** 每次模型请求的耗时与输出量；旧消息、导入的历史可能没有。 */
  requestTimings?: MessageRequestTiming[]
  /** 服务端工具调用的耗时；旧消息、导入的历史可能没有。 */
  toolTimings?: MessageToolTiming[]
  /**
   * 从旧会话分支时继承过来的用量记录条数，只用于避免重复计入本地统计。
   * 分支里继续生成产生的新请求会追加到 usageHistory 末尾，不受此值影响。
   */
  usageInheritedCount?: number
  /** 本机保存的赞/踩反馈，仅用于界面回显。 */
  feedback?: MessageFeedback
  error?: {
    /** upload：发送前补传附件失败；compact：发送前自动压缩上下文失败 */
    kind: ApiErrorKind | 'upload' | 'compact'
    message: string
    status?: number
    localMessage?: TranslationMessage
    /** 仅 upload：重新上传是否可能成功（网络、限流、服务端繁忙）；过大、格式不支持为 false */
    retryable?: boolean
  }
}

/** 手动压缩失败，等待用户重试；自动压缩的失败显示在回复气泡里。 */
export type CompactError = {
  message: string
  localMessage?: TranslationMessage
  retryable: boolean
  upToId: string
  rounds: number
}

/** 正在压缩上下文的会话任务（含 AbortController，属于非响应式编排状态）。 */
export type CompactTask = {
  controller: AbortController
  /** 压缩边界；用于在消息流中显示进度气泡。 */
  upToId: string
  /** 本次摘要覆盖的轮次数。 */
  rounds: number
}

/** 仅改变后续请求的上下文，不删除本地消息；绑定当前分支上的压缩边界。 */
export type SessionCompaction = {
  summary: string
  createdAt: number
  /** 摘要覆盖到的最后一条消息；不在当前分支时忽略该记录。 */
  upToId: string
  /** 压缩时保留的轮数快照。 */
  keepRounds: number
  /** 摘要覆盖的轮次数，用于展示。 */
  rounds: number
  beforeTokens: number
  afterTokens: number
}

export type Message = UserMessage | AssistantMessage

import type { Partner } from '@/stores/partners'

export type Session = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  /** 置顶时间；未置顶时缺省。置顶不修改 updatedAt，避免取消置顶后跳到「今天」。 */
  pinnedAt?: number
  /** 包含所有分支的消息，按创建顺序存储。 */
  messages: Message[]
  /** undefined 表示线性消息列表；null 表示空会话。 */
  rootMessageId?: string | null
  /** 当前分支的上下文压缩记录；导入的历史不包含该字段。 */
  compaction?: SessionCompaction
  /** 创建时选中的搭档快照；后续编辑搭档不会改写已有会话的行为。 */
  partner?: Partner
}

/** 会话列表元数据；消息只在打开会话时加载。 */
export type SessionSummary = Pick<
  Session,
  'id' | 'title' | 'createdAt' | 'updatedAt' | 'pinnedAt'
>

/** 缺少 pinnedAt 或 pinnedAt 不为正数时视为未置顶。 */
export const isPinned = (session: { pinnedAt?: number }) =>
  session.pinnedAt !== undefined && session.pinnedAt > 0

/** 显式提取字段，避免将完整会话的消息带进列表。 */
export const toSessionSummary = (session: SessionSummary): SessionSummary => ({
  id: session.id,
  title: session.title,
  createdAt: session.createdAt,
  updatedAt: session.updatedAt,
  ...(session.pinnedAt === undefined ? {} : { pinnedAt: session.pinnedAt }),
})

/** 一次回复请求的消息快照；prefix 仅用于续写已有回答。 */
export type ChatRequest = { history: Message[]; question: UserMessage; prefix?: AssistantMessage }
