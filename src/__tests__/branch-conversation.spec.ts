// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, test } from 'vitest'
import {
  branchConversation,
  canBranchReply,
  collectUsageSummary,
  canContinueReply,
} from '@/services/chat'
import type { AssistantMessage, MessageUsageRecord, Session } from '@/services/chat'
import { useChatStore } from '@/stores/chat'

const usage = (patch: Partial<MessageUsageRecord> = {}): MessageUsageRecord => ({
  input_tokens: 10,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 100,
  output_tokens: 5,
  requestedAt: 1,
  ...patch,
})

const assistant = (id: string, parentId: string, patch: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id,
  role: 'assistant',
  createdAt: 2,
  parentId,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text: id }],
  usage: usage(),
  usageHistory: [usage()],
  ...patch,
})

const makeSource = (): Session => ({
  id: 'source',
  title: '分支测试',
  createdAt: 1,
  updatedAt: 4,
  rootMessageId: 'u1',
  messages: [
    { id: 'u1', role: 'user', content: '第一问', files: [], createdAt: 1, parentId: null, selectedChildId: 'a1' },
    assistant('a1', 'u1', { usageHistory: [usage(), usage({ input_tokens: 20 })] }),
    { id: 'u2', role: 'user', content: '第二问', files: [], createdAt: 3, parentId: 'a1', selectedChildId: 'a2' },
    assistant('a2', 'u2'),
  ],
})

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
})

test('可从指定回复创建独立新对话，并按可见分支截断', () => {
  const source = makeSource()
  const store = useChatStore()
  store.$patch({
    ready: true,
    sessions: [{ id: source.id, title: source.title, createdAt: source.createdAt, updatedAt: source.updatedAt }],
    sessionCache: { [source.id]: source },
    activeId: source.id,
  })
  const original = structuredClone(source)

  const id = branchConversation(source.id, 'a1')
  expect(id).toBeTruthy()
  expect(id).not.toBe(source.id)
  const branch = store.sessionCache[id!]
  expect(branch).toBeTruthy()
  expect(branch?.title).toBe('分支测试')
  expect(branch?.messages.map((message) => message.id)).toEqual(['u1', 'a1'])
  expect(branch?.messages[1]).toMatchObject({ role: 'assistant', usageInheritedCount: 2 })
  expect(store.activeId).toBe(id)
  expect(store.sessions[0]?.id).toBe(id)
  expect(source).toEqual(original)
  expect(store.sessionCache[source.id]).toEqual(original)
})

test('分支复制的历史用量不重复计入总用量，原会话仍正常计数', () => {
  const source = makeSource()
  const store = useChatStore()
  store.$patch({
    ready: true,
    sessions: [{ id: source.id, title: source.title, createdAt: source.createdAt, updatedAt: source.updatedAt }],
    sessionCache: { [source.id]: source },
    activeId: source.id,
  })
  const id = branchConversation(source.id, 'a1')
  const summary = collectUsageSummary(Object.values(store.sessionCache))
  expect(summary.totals).toEqual({
    cacheHitInput: 300,
    cacheMissInput: 40,
    output: 15,
    requests: 3,
  })
  expect(id).toBeTruthy()
})

test('仅完成或已停止且有内容的回复可分支', () => {
  expect(canBranchReply(assistant('ok', 'u'))).toBe(true)
  expect(canBranchReply(assistant('stopped', 'u', { status: 'stopped' }))).toBe(true)
  expect(canBranchReply(assistant('streaming', 'u', { status: 'streaming' }))).toBe(false)
  expect(canBranchReply(assistant('error', 'u', { status: 'error' }))).toBe(false)

  const store = useChatStore()
  store.$patch({ sessionCache: { source: makeSource() } })
  expect(branchConversation('source', 'missing')).toBeNull()
  expect(branchConversation('source', 'u1')).toBeNull()
  expect(canContinueReply(assistant('empty', 'u', { blocks: [] }))).toBe(false)
})
