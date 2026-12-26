// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  newChat,
  removeSession,
  renameSession,
  selectSession,
  sendMessage,
  type Session,
} from '@/services/chat'
import { loadSession, saveSession } from '@/services/storage'
import { useChatStore } from '@/stores/chat'
import { useDraftsStore } from '@/stores/drafts'

const unique = (name: string) => `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`

const makeSession = (id: string, title: string, updatedAt: number): Session => ({
  id,
  title,
  createdAt: updatedAt - 1,
  updatedAt,
  messages: [],
})

const waitFor = async (condition: () => boolean | Promise<boolean>, timeout = 3000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await condition()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('Timed out waiting for test condition')
}

describe('chat create/rename/delete immutable semantics', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('sendMessage creates new arrays, while newChat/selectSession only update activeId', async () => {
    const raf = vi.fn<(callback: FrameRequestCallback) => number>((callback) => {
      setTimeout(() => callback(0), 0)
      return 1
    })
    vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id))
    const encoder = new TextEncoder()
    const frame = (payload: unknown) => [
      encoder.encode(`event: message\ndata: ${JSON.stringify(payload)}\n\n`),
    ]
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
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '完成' } },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', title: '创建测试' },
        usage: {
          input_tokens: 1,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          output_tokens: 2,
        },
      },
      { type: 'message_stop' },
    ]
    const fetchMock = vi.fn<typeof fetch>(async () => {
      const stream = new ReadableStream({
        start(controller) {
          for (const payload of frames) {
            for (const bytes of frame(payload)) controller.enqueue(bytes)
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
    try {
      const store = useChatStore()
      store.$patch({ ready: true })
      const sessionsBefore = store.sessions
      const cacheBefore = store.sessionCache
      const activeBefore = store.activeId
      useDraftsStore().setDraftText(null, '你好')

      expect(sendMessage(null)).toBe(true)

      // Creation replaces top-level refs; previous snapshots stay untouched.
      expect(store.sessions).not.toBe(sessionsBefore)
      expect(sessionsBefore).toEqual([])
      expect(store.sessionCache).not.toBe(cacheBefore)
      expect(cacheBefore).toEqual({})
      expect(activeBefore).toBeNull()
      expect(store.activeId).not.toBeNull()
      const createdId = store.activeId!
      expect(store.sessions).toHaveLength(1)
      expect(store.sessionCache[createdId]?.messages).toHaveLength(2)

      await waitFor(() => store.streaming[createdId] === undefined)
      const sessionsAfter = store.sessions
      const cacheAfter = store.sessionCache

      newChat()
      expect(store.activeId).toBeNull()
      expect(store.sessions).toBe(sessionsAfter)
      expect(store.sessionCache).toBe(cacheAfter)

      selectSession(createdId)
      expect(store.activeId).toBe(createdId)
      expect(store.sessions).toBe(sessionsAfter)
      expect(store.sessionCache).toBe(cacheAfter)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await new Promise((resolve) => setTimeout(resolve, 30))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('renameSession replaces the session record and summary array without mutating old snapshots', async () => {
    const store = useChatStore()
    const idA = unique('rename-a')
    const idB = unique('rename-b')
    const a = makeSession(idA, '旧标题', 2)
    const b = makeSession(idB, '另一个会话', 1)
    await saveSession(a)
    await saveSession(b)
    store.$patch({
      sessions: [
        { id: idA, title: '旧标题', createdAt: 1, updatedAt: 2 },
        { id: idB, title: '另一个会话', createdAt: 0, updatedAt: 1 },
      ],
      sessionCache: { [idA]: a, [idB]: b },
      activeId: idA,
    })
    const sessionsBefore = store.sessions
    const cacheBefore = store.sessionCache
    const sessionBefore = store.sessionCache[idA]!
    const messagesBefore = sessionBefore.messages

    renameSession(idA, '新标题')

    expect(store.sessions).not.toBe(sessionsBefore)
    expect(store.sessionCache).not.toBe(cacheBefore)
    expect(store.sessionCache[idA]).not.toBe(sessionBefore)
    expect(store.sessionCache[idA]!.title).toBe('新标题')
    // The nested messages array is intentionally reused when only the title changes.
    expect(store.sessionCache[idA]!.messages).toBe(messagesBefore)

    // Old snapshots remain unchanged.
    expect(sessionsBefore[0]).toMatchObject({ id: idA, title: '旧标题' })
    expect(sessionBefore.title).toBe('旧标题')
    expect(cacheBefore[idA]).toBe(sessionBefore)
    expect(store.sessions[0]).toMatchObject({ id: idA, title: '新标题' })
    expect(store.sessions[1]).toMatchObject({ id: idB, title: '另一个会话' })

    await waitFor(async () => (await loadSession(idA))?.title === '新标题')
  })

  it('removeSession replaces collections and drops only the deleted key, preserving old arrays', async () => {
    const store = useChatStore()
    const idA = unique('delete-a')
    const idB = unique('delete-b')
    const a = makeSession(idA, '待删除', 2)
    const b = makeSession(idB, '保留', 1)
    await saveSession(a)
    await saveSession(b)
    store.$patch({
      sessions: [
        { id: idA, title: '待删除', createdAt: 1, updatedAt: 2 },
        { id: idB, title: '保留', createdAt: 0, updatedAt: 1 },
      ],
      sessionCache: { [idA]: a, [idB]: b },
      sessionLoadErrors: { [idA]: false, keep: true },
      sessionSaveErrors: { [idA]: true, keep: true },
      activeId: idB,
    })
    const sessionsBefore = store.sessions
    const cacheBefore = store.sessionCache
    const loadErrorsBefore = store.sessionLoadErrors
    const saveErrorsBefore = store.sessionSaveErrors

    expect(await removeSession(idA)).toBe(true)

    expect(store.sessions).not.toBe(sessionsBefore)
    expect(store.sessionCache).not.toBe(cacheBefore)
    expect(store.sessionLoadErrors).not.toBe(loadErrorsBefore)
    expect(store.sessionSaveErrors).not.toBe(saveErrorsBefore)
    expect(store.sessions.map((session) => session.id)).toEqual([idB])
    expect(store.sessionCache[idA]).toBeUndefined()
    expect(store.sessionCache[idB]).toBe(b)
    expect(store.sessionLoadErrors).toEqual({ keep: true })
    expect(store.sessionSaveErrors).toEqual({ keep: true })
    // Deleting a non-active session keeps the active selection.
    expect(store.activeId).toBe(idB)

    // Old snapshots remain unchanged and readable.
    expect(sessionsBefore).toHaveLength(2)
    expect(cacheBefore[idA]).toBe(a)
    expect(loadErrorsBefore).toEqual({ [idA]: false, keep: true })
    expect(saveErrorsBefore).toEqual({ [idA]: true, keep: true })
    expect(await loadSession(idA)).toBeUndefined()
    expect(await loadSession(idB)).toEqual(b)
  })
})
