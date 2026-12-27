// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sendMessage, type AssistantMessage } from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import { useDraftsStore } from '@/stores/drafts'
import { useSettingsStore } from '@/stores/settings'

const encoder = new TextEncoder()

const waitFor = async (condition: () => boolean, timeout = 3000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('Timed out waiting for test condition')
}

const sse = (chunks: string[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
  )

const messageChunk = (payload: unknown) =>
  `event: message\ndata: ${JSON.stringify(payload)}\n\n`

const currentReply = (id: string): AssistantMessage => {
  const store = useChatStore()
  const last = store.sessionCache[id]?.messages.at(-1)
  if (last?.role !== 'assistant') throw new Error('assistant reply not found')
  return last
}

describe('chat streaming protocol fields', () => {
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
    useDraftsStore().setDraftText(null, '协议测试')
  })

  it('keeps thinking, signature, citations, stop reason, and usage from real protocol events', async () => {
    const messageStart = {
      type: 'message_start',
      message: {
        id: 'msg_protocol',
        type: 'message',
        role: 'assistant',
        model: 'deepseek-flash',
        content: [],
        usage: {
          input_tokens: 10,
          cache_creation_input_tokens: 2,
          cache_read_input_tokens: 3,
          output_tokens: 0,
        },
      },
    }
    const citation = {
      type: 'web_search_result_location',
      url: 'https://example.com/result',
      title: 'Example result',
      cited_text: 'Excerpt',
    } as const
    const finalUsage = {
      input_tokens: 10,
      cache_creation_input_tokens: 2,
      cache_read_input_tokens: 3,
      output_tokens: 6,
      server_tool_use: { web_search_requests: 2, tool_search: 0 },
    }
    const chunks = [
      messageChunk(messageStart),
      messageChunk({
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'thinking', thinking: '', signature: '' },
      }),
      messageChunk({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'thinking_delta', thinking: '思考' },
      }),
      messageChunk({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'thinking_delta', thinking: '过程' },
      }),
      messageChunk({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'signature_delta', signature: 'sig-123' },
      }),
      // This protocol uses Anthropic-style thinking_delta; an unrelated field is ignored.
      messageChunk({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'reasoning_content', text: 'ignored' },
      }),
      messageChunk({ type: 'content_block_stop', index: 0 }),
      messageChunk({
        type: 'content_block_start',
        index: 1,
        content_block: { type: 'text', text: '' },
      }),
      messageChunk({
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'text_delta', text: '最终答案' },
      }),
      messageChunk({
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'citations_delta', citation },
      }),
      messageChunk({ type: 'content_block_stop', index: 1 }),
      messageChunk({
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', stop_sequence: null, title: '协议测试' },
        usage: finalUsage,
      }),
      messageChunk({ type: 'message_stop' }),
    ]
    const fetchMock = vi.fn<typeof fetch>(async () => sse(chunks))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const store = useChatStore()
      expect(sendMessage(null)).toBe(true)
      const id = store.activeId!
      await waitFor(() => store.streaming[id] === undefined)

      const reply = currentReply(id)
      expect(reply.status).toBe('done')
      expect(reply.stopReason).toBe('end_turn')
      expect(reply.usage).toEqual(finalUsage)
      expect(reply.blocks).toHaveLength(2)
      expect(reply.blocks[0]).toMatchObject({
        type: 'thinking',
        thinking: '思考过程',
        signature: 'sig-123',
      })
      expect((reply.blocks[0] as { startedAt?: number }).startedAt).toEqual(expect.any(Number))
      expect((reply.blocks[0] as { endedAt?: number }).endedAt).toEqual(expect.any(Number))
      expect(reply.blocks[1]).toMatchObject({
        type: 'text',
        text: '最终答案',
        citations: [citation],
      })
      expect(store.sessionCache[id]!.title).toBe('协议测试')
      expect(store.streaming).toEqual({})
      expect(fetchMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('turns a server error event into a stream error while keeping received content', async () => {
    const chunks = [
      messageChunk({
        type: 'message_start',
        message: {
          id: 'msg_error',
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
      }),
      messageChunk({
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'text', text: '' },
      }),
      messageChunk({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: '已收到' },
      }),
      `event: error\ndata: ${JSON.stringify({ error: { message: '服务繁忙' } })}\n\n`,
    ]
    const fetchMock = vi.fn<typeof fetch>(async () => sse(chunks))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const store = useChatStore()
      expect(sendMessage(null)).toBe(true)
      const id = store.activeId!
      await waitFor(() => store.streaming[id] === undefined)

      const reply = currentReply(id)
      expect(reply.status).toBe('error')
      expect(reply.error).toMatchObject({ kind: 'stream', message: '服务繁忙' })
      expect(reply.blocks[0]).toMatchObject({ type: 'text', text: '已收到' })
      expect(store.streaming).toEqual({})
      expect(store.compacting).toEqual({})
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('stores the selected model and sends the selected reasoning effort only when thinking is enabled', async () => {
    const settings = useSettingsStore()
    settings.setModel('deepseek-v4-pro')
    settings.setReasoningEffort('max')
    settings.setThinking(true)
    const chunks = [
      messageChunk({
        type: 'message_start',
        message: {
          id: 'msg_model_options',
          type: 'message',
          role: 'assistant',
          model: 'deepseek-v4-pro',
          content: [],
          usage: {
            input_tokens: 10,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 0,
            output_tokens: 0,
          },
        },
      }),
      messageChunk({
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        usage: {
          input_tokens: 10,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          output_tokens: 3,
        },
      }),
      messageChunk({ type: 'message_stop' }),
    ]
    const fetchMock = vi.fn<typeof fetch>(async () => sse(chunks))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const store = useChatStore()
      expect(sendMessage(null)).toBe(true)
      const id = store.activeId!
      await waitFor(() => store.streaming[id] === undefined)

      const call = fetchMock.mock.calls[0]
      expect(call?.[0]).toContain('/anthropic/v1/messages')
      const body = JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>
      expect(body.model).toBe('deepseek-v4-pro')
      expect(body.thinking).toEqual({ type: 'enabled' })
      expect(body.output_config).toEqual({ effort: 'max' })

      const reply = currentReply(id)
      expect(reply.model).toBe('deepseek-v4-pro')
      expect(reply.reasoningEffort).toBe('max')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
