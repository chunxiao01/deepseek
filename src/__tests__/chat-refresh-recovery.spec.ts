// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  bindChatPersistence,
  initChat,
  selectSession,
  sendMessage,
  stopReply,
  type AssistantMessage,
} from '@/services/chat'
import { runtime } from '@/services/chat/chatRuntime'
import { loadSession } from '@/services/storage'
import { useChatStore } from '@/stores/chat'
import { useDraftsStore } from '@/stores/drafts'

const encoder = new TextEncoder()
const waitFor = async (
  condition: () => boolean | Promise<boolean>,
  timeout = 3000,
) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await condition()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('Timed out waiting for test condition')
}

const frame = (payload: unknown) => `event: message\ndata: ${JSON.stringify(payload)}\n\n`

describe('chat persistence across a simulated reload', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('persists a streaming reply on pagehide and settles it to stopped on the next load', async () => {
    const raf = vi.fn<(callback: FrameRequestCallback) => number>((callback) => {
      setTimeout(() => callback(0), 0)
      return 1
    })
    vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id))
    const chunks = [
      frame({
        type: 'message_start',
        message: {
          id: 'msg_refresh',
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
      frame({
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'text', text: '' },
      }),
      frame({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: '刷新前' },
      }),
    ]
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
              // Keep the SSE stream open to simulate a reply still being generated.
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const oldPinia = createPinia()
    setActivePinia(oldPinia)
    const oldStore = useChatStore()
    oldStore.$patch({ ready: true })
    useDraftsStore().setDraftText(null, '刷新测试')
    const unbind = bindChatPersistence()
    let id: string | null = null
    try {
      expect(sendMessage(null)).toBe(true)
      id = oldStore.activeId!
      await waitFor(() => {
        const last = oldStore.sessionCache[id!]?.messages.at(-1)
        const block = last?.role === 'assistant' ? last.blocks[0] : undefined
        return block?.type === 'text' && block.text === '刷新前'
      })
      expect(oldStore.streaming[id]).toBeDefined()
      expect(runtime.streamFlushes.has(id)).toBe(true)

      // Same save path used on pagehide / tab hide.
      window.dispatchEvent(new Event('pagehide'))
      await waitFor(async () => {
        const saved = await loadSession(id!)
        const last = saved?.messages.at(-1)
        return last?.role === 'assistant' && last.status === 'streaming'
      })

      // Simulate a fresh page: new Pinia/store reading persisted IndexedDB data.
      const freshPinia = createPinia()
      setActivePinia(freshPinia)
      const freshStore = useChatStore()
      await initChat()
      selectSession(id)
      await waitFor(() => freshStore.sessionCache[id!] !== undefined)
      const restored = freshStore.sessionCache[id!]!.messages.at(-1) as AssistantMessage
      expect(restored.status).toBe('stopped')
      expect(restored.error).toBeUndefined()
      expect(restored.blocks[0]).toMatchObject({ type: 'text', text: '刷新前' })
      expect(freshStore.activeId).toBe(id)

      // The old tab's stream is still alive in this test process; stop it with its old Pinia.
      setActivePinia(oldPinia)
      stopReply(id)
      await waitFor(() => oldStore.streaming[id!] === undefined)
      unbind()
    } finally {
      if (id !== null) {
        setActivePinia(oldPinia)
        stopReply(id)
      }
      unbind()
      vi.unstubAllGlobals()
      await new Promise((resolve) => setTimeout(resolve, 30))
    }
  })
})
