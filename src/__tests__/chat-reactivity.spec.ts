// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { computed, watch } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { updateReply } from '@/services/chat/chatRuntime'
import { sendMessage, type AssistantMessage, type Session, type UserMessage } from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import { useDraftsStore } from '@/stores/drafts'

const user: UserMessage = {
  id: 'u1',
  role: 'user',
  content: '问题',
  files: [],
  createdAt: 1,
}

const reply = (text: string): AssistantMessage => ({
  id: 'a1',
  role: 'assistant',
  createdAt: 2,
  model: 'deepseek-flash',
  prefix: true,
  status: 'streaming',
  blocks: [{ type: 'text', text }],
})

const session: Session = {
  id: 's1',
  title: '测试会话',
  createdAt: 1,
  updatedAt: 1,
  messages: [user, reply('A')],
}

describe('chat store streaming reactivity', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('replaces messages/session references on streaming updates and invalidates computed/watch', async () => {
    const store = useChatStore()
    store.$patch({
      activeId: session.id,
      sessions: [{ id: session.id, title: session.title, createdAt: 1, updatedAt: 1 }],
      sessionCache: { [session.id]: session },
    })

    const text = computed(() => {
      const last = store.sessionCache[session.id]?.messages.at(-1)
      if (last?.role !== 'assistant') {
        return ''
      }
      const block = last.blocks[0]
      return block?.type === 'text' ? block.text : ''
    })
    const seen: string[] = []
    const stop = watch(text, (value) => seen.push(value), { immediate: true, flush: 'sync' })

    const originalSession = store.sessionCache[session.id]!
    const originalMessages = originalSession.messages
    const originalReply = originalMessages[1] as AssistantMessage

    updateReply(session.id, reply('AB'))

    const nextSession = store.sessionCache[session.id]!
    expect(nextSession).not.toBe(originalSession)
    expect(nextSession.messages).not.toBe(originalMessages)
    expect(nextSession.messages[1]).not.toBe(originalReply)
    // Old snapshots stay intact: this is a copy-on-write update, not an array mutation.
    expect(originalMessages).toHaveLength(2)
    expect(originalReply.blocks[0]).toEqual({ type: 'text', text: 'A' })
    expect(seen).toEqual(['A', 'AB'])

    const nextMessages = nextSession.messages
    updateReply(session.id, reply('ABC'))
    expect(store.sessionCache[session.id]!.messages).not.toBe(nextMessages)
    expect(seen).toEqual(['A', 'AB', 'ABC'])
    expect(text.value).toBe('ABC')
    stop()
    await new Promise((resolve) => setTimeout(resolve, 20))
  })

  it('renders intermediate SSE text through the real sendMessage/streaming path', async () => {
    const raf = vi.fn<(callback: FrameRequestCallback) => number>((callback) => {
      setTimeout(() => callback(0), 0)
      return 1
    })
    vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id))
    try {
      const encoder = new TextEncoder()
      const frames = [
        {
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
        },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '流' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '式' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '回答' } },
        { type: 'content_block_stop', index: 0 },
        {
          type: 'message_delta',
          delta: { stop_reason: 'end_turn', title: '流式测试' },
          usage: {
            input_tokens: 1,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 0,
            output_tokens: 4,
          },
        },
        { type: 'message_stop' },
      ]
      const fetchMock = vi.fn<typeof fetch>(async () => {
        const stream = new ReadableStream({
          async start(controller) {
            for (const frame of frames) {
              controller.enqueue(
                encoder.encode(`event: message\ndata: ${JSON.stringify(frame)}\n\n`),
              )
              await new Promise((resolve) => setTimeout(resolve, 25))
            }
            controller.close()
          },
        })
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        })
      })
      vi.stubGlobal('fetch', fetchMock)
      const store = useChatStore()
      store.$patch({ ready: true })
      useDraftsStore().setDraftText(null, '你好')
      const seenTexts: string[] = []
      const seenMessageArrays = new Set<Session['messages']>()
      const stop = watch(
        () => {
          const id = store.activeId
          const messages = id === null ? undefined : store.sessionCache[id]?.messages
          if (messages) seenMessageArrays.add(messages)
          const last = messages?.at(-1)
          const block = last?.role === 'assistant' ? last.blocks[0] : undefined
          return block?.type === 'text' ? block.text : ''
        },
        (text) => seenTexts.push(text),
        { immediate: true, flush: 'sync' },
      )

      expect(sendMessage(null)).toBe(true)
      const deadline = Date.now() + 3000
      while (Date.now() < deadline) {
        const id = store.activeId
        const last = id === null ? undefined : store.sessionCache[id]?.messages.at(-1)
        if (last?.role === 'assistant' && last.status === 'done') break
        await new Promise((resolve) => setTimeout(resolve, 10))
      }

      const id = store.activeId!
      const assistant = store.sessionCache[id]!.messages.at(-1) as AssistantMessage
      expect(assistant.status).toBe('done')
      expect(assistant.blocks[0]).toMatchObject({ type: 'text', text: '流式回答' })
      expect(seenTexts.filter((text) => text.length > 0)).toEqual(
        expect.arrayContaining(['流', '流式', '流式回答']),
      )
      expect(seenMessageArrays.size).toBeGreaterThan(2)
      expect(store.sessionCache[id]!.title).toBe('流式测试')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      stop()
      await new Promise((resolve) => setTimeout(resolve, 30))
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
