// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  regenerateReply,
  sendMessage,
  stopReply,
  type AssistantMessage,
  type Session,
  type UserMessage,
} from '@/services/chat'
import { runtime } from '@/services/chat/chatRuntime'
import { streamReply } from '@/services/chat/streaming'
import { saveFiles } from '@/services/storage'
import { useUploadsStore } from '@/stores/attachments'
import { useChatStore } from '@/stores/chat'
import { useDraftsStore } from '@/stores/drafts'

const encoder = new TextEncoder()
const unique = (name: string) => `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`

const frame = (payload: unknown) => `event: message\ndata: ${JSON.stringify(payload)}\n\n`

const messageStart = {
  type: 'message_start',
  message: {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'deepseek-flash',
    content: [],
    usage: {
      input_tokens: 1,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      output_tokens: 0,
    },
  },
}

const textStart = { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }
const textStop = { type: 'content_block_stop', index: 0 }
const messageStop = { type: 'message_stop' }
const delta = (text: string) => ({
  type: 'content_block_delta',
  index: 0,
  delta: { type: 'text_delta', text },
})
const messageDelta = (title: string) => ({
  type: 'message_delta',
  delta: { stop_reason: 'end_turn', title },
  usage: {
    input_tokens: 1,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    output_tokens: 4,
  },
})

const sse = (frames: unknown[], options: { holdOpen?: boolean } = {}) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const payload of frames) {
          controller.enqueue(encoder.encode(frame(payload)))
        }
        if (!options.holdOpen) {
          controller.close()
        }
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
  )

const waitFor = async (condition: () => boolean, timeout = 3000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('Timed out waiting for test condition')
}

const currentReply = (id: string): AssistantMessage => {
  const store = useChatStore()
  const last = store.sessionCache[id]?.messages.at(-1)
  if (last?.role !== 'assistant') throw new Error('assistant reply not found')
  return last
}

describe('chat streaming error, cancellation, and retry cleanup', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    const raf = vi.fn<(callback: FrameRequestCallback) => number>((callback) => {
      setTimeout(() => callback(0), 0)
      return 1
    })
    vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id))
    const store = useChatStore()
    store.$patch({ ready: true })
    useDraftsStore().setDraftText(null, '测试')
  })

  it('settles a connection interrupted before message_stop as error and clears streaming state', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      sse([messageStart, textStart, delta('部分回答'), textStop]),
    )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const store = useChatStore()
      expect(sendMessage(null)).toBe(true)
      const id = store.activeId!
      await waitFor(() => store.streaming[id] === undefined)

      const reply = currentReply(id)
      expect(reply.status).toBe('error')
      expect(reply.error?.kind).toBe('interrupted')
      expect(reply.blocks[0]).toMatchObject({ type: 'text', text: '部分回答' })
      expect(store.streaming).toEqual({})
      expect(store.compacting).toEqual({})
      expect(runtime.streamFlushes.has(id)).toBe(false)
      expect(runtime.titleRequests.size).toBe(0)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('settles a user cancellation as stopped and leaves no active stream or flush task', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      sse([messageStart, textStart, delta('取消前')], { holdOpen: true }),
    )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const store = useChatStore()
      expect(sendMessage(null)).toBe(true)
      const id = store.activeId!
      await waitFor(() => {
        const last = store.sessionCache[id]?.messages.at(-1)
        const block = last?.role === 'assistant' ? last.blocks[0] : undefined
        return block?.type === 'text' && block.text === '取消前'
      })
      expect(store.streaming[id]).toBeDefined()

      stopReply(id)
      await waitFor(() => store.streaming[id] === undefined)

      const reply = currentReply(id)
      expect(reply.status).toBe('stopped')
      expect(reply.error).toBeUndefined()
      expect(reply.blocks[0]).toMatchObject({ type: 'text', text: '取消前' })
      expect(store.streaming).toEqual({})
      expect(store.compacting).toEqual({})
      expect(runtime.streamFlushes.has(id)).toBe(false)
      expect(runtime.titleRequests.size).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('can regenerate after an interrupted stream and recovers a clean done state', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock
      .mockResolvedValueOnce(sse([messageStart, textStart, delta('中断前'), textStop]))
      .mockResolvedValueOnce(
        sse([messageStart, textStart, delta('恢复成功'), textStop, messageDelta('恢复会话'), messageStop]),
      )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const store = useChatStore()
      expect(sendMessage(null)).toBe(true)
      const id = store.activeId!
      await waitFor(() => store.streaming[id] === undefined)
      const failed = currentReply(id)
      expect(failed.status).toBe('error')
      expect(store.streaming).toEqual({})

      regenerateReply(id)
      await waitFor(
        () => store.streaming[id] === undefined && currentReply(id).status === 'done',
      )
      const retried = currentReply(id)
      expect(retried.id).not.toBe(failed.id)
      expect(retried.status).toBe('done')
      expect(retried.error).toBeUndefined()
      expect(retried.blocks[0]).toMatchObject({ type: 'text', text: '恢复成功' })
      // The failed version remains available as a branch; only the active version is clean.
      expect(store.sessionCache[id]!.messages).toContainEqual(failed)
      expect(store.sessionCache[id]!.messages.at(-1)).toBe(retried)
      expect(store.sessionCache[id]!.title).toBe('恢复会话')
      expect(store.streaming).toEqual({})
      expect(store.compacting).toEqual({})
      expect(runtime.streamFlushes.has(id)).toBe(false)
      expect(runtime.titleRequests.size).toBe(0)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('automatically reuploads an invalidated file id, retries, and recovers the stream', async () => {
    const store = useChatStore()
    const id = unique('retry-session')
    const fileId = unique('retry-file')
    await saveFiles([{ id: fileId, blob: new Blob(['original']) }])
    const user: UserMessage = {
      id: unique('retry-user'),
      role: 'user',
      content: '看这个文件',
      createdAt: 1,
      files: [
        {
          id: fileId,
          serverId: 'file_old',
          imageSizeChecked: true,
          name: 'notes.txt',
          size: 8,
          isImage: false,
          mimeType: 'text/plain',
        },
      ],
    }
    const initial: AssistantMessage = {
      id: unique('retry-reply'),
      role: 'assistant',
      createdAt: 2,
      model: 'deepseek-flash',
      prefix: true,
      status: 'pending',
      blocks: [],
    }
    const session: Session = {
      id,
      title: '附件重试',
      createdAt: 1,
      updatedAt: 1,
      messages: [user, initial],
    }
    store.$patch({
      sessionCache: { [id]: session },
      sessions: [{ id, title: session.title, createdAt: 1, updatedAt: 1 }],
      activeId: id,
    })
    const uploads = useUploadsStore()
    const uploadSpy = vi.spyOn(uploads, 'uploadAttachment').mockResolvedValue('file_new')
    let messagesCalls = 0
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.endsWith('/files')) {
        return new Response(JSON.stringify({ id: 'file_new' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      messagesCalls += 1
      if (messagesCalls === 1) {
        return new Response(
          JSON.stringify({
            error: { message: 'file_ids do not exist or are not created under your account' },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return sse([
        messageStart,
        textStart,
        delta('附件重试成功'),
        textStop,
        messageDelta('附件重试'),
        messageStop,
      ])
    })
    vi.stubGlobal('fetch', fetchMock)
    try {
      await streamReply(id, initial, { history: [], question: user })

      expect(uploadSpy).toHaveBeenCalledTimes(1)
      expect(messagesCalls).toBe(2)
      const done = store.sessionCache[id]!.messages.at(-1) as AssistantMessage
      expect(done.status).toBe('done')
      expect(done.error).toBeUndefined()
      expect(done.blocks[0]).toMatchObject({ type: 'text', text: '附件重试成功' })
      expect((store.sessionCache[id]!.messages[0] as UserMessage).files[0]?.serverId).toBe(
        'file_new',
      )
      expect(store.streaming).toEqual({})
      expect(store.compacting).toEqual({})
      expect(runtime.streamFlushes.has(id)).toBe(false)
      expect(runtime.titleRequests.size).toBe(0)
    } finally {
      uploadSpy.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})
