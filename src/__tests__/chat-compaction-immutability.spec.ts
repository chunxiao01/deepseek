// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compactSession, type AssistantMessage, type Session, type UserMessage } from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import { useSettingsStore } from '@/stores/settings'

const encoder = new TextEncoder()
const frame = (payload: unknown) => `event: message\ndata: ${JSON.stringify(payload)}\n\n`

const waitFor = async (condition: () => boolean, timeout = 3000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('Timed out waiting for test condition')
}

const user = (id: string, content: string): UserMessage => ({
  id,
  role: 'user',
  content,
  files: [],
  createdAt: 1,
})

const reply = (id: string, text: string): AssistantMessage => ({
  id,
  role: 'assistant',
  createdAt: 2,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text }],
})

describe('chat compaction immutability', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('adds compaction metadata by replacing the session while reusing the messages array', async () => {
    const id = `compact-${Date.now()}`
    // Keep budget is 1% of 1,000,000 (10k); the early round exceeds it and is summarized.
    const earlyUser = user('u1', '早'.repeat(12_000))
    const earlyReply = reply('a1', '早期回答')
    const lateUser = user('u2', '现在')
    const lateReply = reply('a2', '最近回答')
    const session: Session = {
      id,
      title: '压缩测试',
      createdAt: 1,
      updatedAt: 5,
      messages: [earlyUser, earlyReply, lateUser, lateReply],
    }
    const store = useChatStore()
    store.$patch({
      sessionCache: { [id]: session },
      sessions: [{ id, title: session.title, createdAt: 1, updatedAt: 5 }],
      activeId: id,
    })
    const settings = useSettingsStore()
    settings.setApiKey('sk-test')
    settings.setCompactRetainPercent(1)
    const summary = '早期对话摘要'
    const chunks = [
      {
        type: 'message_start',
        message: {
          id: 'msg_compact',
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
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: summary } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
      { type: 'message_stop' },
    ]
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              for (const payload of chunks) controller.enqueue(encoder.encode(frame(payload)))
              controller.close()
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
    )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const beforeSession = store.sessionCache[id]!
      const beforeMessages = beforeSession.messages
      const beforeMessageRefs = [...beforeMessages]

      expect(compactSession(id)).toBe('started')
      expect(store.compacting[id]).toBeDefined()
      await waitFor(() => {
        const current = store.sessionCache[id]
        return (
          store.compacting[id] === undefined &&
          (current?.compaction !== undefined || store.compactErrors[id] !== undefined)
        )
      })

      const afterSession = store.sessionCache[id]!
      expect(afterSession).not.toBe(beforeSession)
      // Compaction stores a summary record only; it must not rewrite the message history.
      expect(afterSession.messages).toBe(beforeMessages)
      expect(afterSession.messages).toEqual(beforeMessageRefs)
      expect(beforeSession.compaction).toBeUndefined()
      expect(afterSession.compaction).toMatchObject({
        summary,
        upToId: 'a1',
        rounds: 1,
        keepRounds: 1,
      })
      expect(afterSession.compaction!.afterTokens).toBeLessThan(
        afterSession.compaction!.beforeTokens,
      )
      expect(store.compacting[id]).toBeUndefined()
      expect(store.compactErrors[id]).toBeUndefined()
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await new Promise((resolve) => setTimeout(resolve, 30))
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
