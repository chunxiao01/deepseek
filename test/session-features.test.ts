import './setup.js'
import assert from 'node:assert/strict'
import { beforeEach, test } from 'vitest'
import * as db from '../src/services/storage/chatDb.js'
import { importArchive } from '../src/services/history/importArchive.js'
import { toIndexEntry, toSessionFile } from '../src/services/history/toArchive.js'
import { sortSessions } from '../src/services/chat/chatRuntime.js'
import { groupSessions } from '../src/services/chat/sessionGroups.js'
import { loadSessionSearchDocs, searchSessions } from '../src/services/chat/sessionSearch.js'
import type {
  FileAttachment,
  Session,
  SessionSummary,
  UserMessage,
} from '../src/services/chat/types.js'
import { archiveFiles, zipOf } from './fixtures.js'

const user = (id: string, content: string, files: FileAttachment[] = []) =>
  ({ id, role: 'user', content, files, createdAt: 1, parentId: null }) as Session['messages'][number]

const reply = (id: string, blocks: unknown[]) =>
  ({
    id,
    role: 'assistant',
    createdAt: 2,
    parentId: null,
    model: null,
    prefix: false,
    status: 'done',
    blocks,
  }) as Session['messages'][number]

const session = (id: string, patch: Partial<Session> = {}): Session => ({
  id,
  title: `本地 ${id}`,
  createdAt: 1_000,
  updatedAt: 1_000,
  rootMessageId: null,
  messages: [],
  ...patch,
})

beforeEach(async () => {
  await db.clearStaging()
  await db.commitStaging()
})

test('置顶排在前面并按置顶时间倒序，未置顶仍按更新时间倒序', () => {
  const summaries: SessionSummary[] = [
    { id: 'p-old', title: 'p-old', createdAt: 1, updatedAt: 100, pinnedAt: 100 },
    { id: 'p-new', title: 'p-new', createdAt: 1, updatedAt: 50, pinnedAt: 200 },
    { id: 'recent', title: 'recent', createdAt: 1, updatedAt: 300 },
    { id: 'older', title: 'older', createdAt: 1, updatedAt: 200 },
  ]
  const sorted = sortSessions(summaries)
  assert.deepEqual(
    sorted.map((item) => item.id),
    ['p-new', 'p-old', 'recent', 'older']
  )
  const groups = groupSessions(sorted, 1_000_000)
  assert.equal(groups[0]?.key, 'pinned')
  assert.deepEqual(
    groups[0]?.sessions.map((item) => item.id),
    ['p-new', 'p-old']
  )
  assert.equal(groups[1]?.key, 'sessionHistoryTimelineLabelToday')
})

test('置顶写入会话与摘要，取消后两处一起清除且不改 updatedAt', async () => {
  await db.saveSession(session('pin-1'))
  await db.setSessionPinned('pin-1', 12345)
  let summary = (await db.loadSessionSummaries()).find((item) => item.id === 'pin-1')
  assert.equal(summary?.pinnedAt, 12345)
  assert.equal((await db.loadSession('pin-1'))?.pinnedAt, 12345)
  assert.equal(summary?.updatedAt, 1_000)

  await db.setSessionPinned('pin-1', undefined)
  summary = (await db.loadSessionSummaries()).find((item) => item.id === 'pin-1')
  assert.equal(summary?.pinnedAt, undefined)
  assert.equal((await db.loadSession('pin-1'))?.pinnedAt, undefined)
  assert.equal(summary?.updatedAt, 1_000)
})

test('归档保留置顶状态：导入可还原，导出可写回', async () => {
  const files = archiveFiles({ sessions: ['a1'] })
  files['chat_sessions/a1.json'] = JSON.stringify({
    ...JSON.parse(files['chat_sessions/a1.json']!),
    pinned: true,
  })
  await db.clearStaging()
  await importArchive(zipOf(files))
  const merged = await db.mergeStaging()
  assert.equal(merged.added, 1)
  const imported = (await db.loadSession('a1'))!
  assert.equal(imported.pinnedAt, Date.parse('2026-01-02T03:04:05.000Z'))
  const exported = toSessionFile(imported, () => null)
  assert.equal(exported.pinned, true)
  assert.equal(toIndexEntry(exported).pinned, true)
})

test('历史搜索：标题命中和正文命中排序、多关键词、摘要与置顶优先级', () => {
  const docs = [
    { id: 'body-new', title: '日常', updatedAt: 300, text: '这里有一个 Alpha 的回答内容' },
    { id: 'title', title: 'Alpha Guide', updatedAt: 100, text: 'unrelated' },
    {
      id: 'pinned',
      title: '旧置顶',
      updatedAt: 50,
      pinnedAt: 500,
      text: 'alpha beta 都在正文里，还有更多上下文内容',
    },
    { id: 'none', title: '无关', updatedAt: 400, text: 'gamma' },
  ]
  assert.deepEqual(
    searchSessions(docs, 'alpha').map((hit) => hit.id),
    ['title', 'pinned', 'body-new']
  )
  const both = searchSessions(docs, 'ALPHA beta')
  assert.deepEqual(
    both.map((hit) => hit.id),
    ['pinned']
  )
  assert.match(both[0]!.snippet ?? '', /alpha beta/)
  // 空查询返回最近会话（置顶优先），UI 在没有关键词时不展示结果区。
  assert.deepEqual(
    searchSessions(docs, '   ').map((hit) => hit.id),
    ['pinned', 'none', 'body-new', 'title']
  )
})

test('历史搜索索引包含用户/助手正文与附件名，不包含思考与模板', async () => {
  const saved = session('search-1', {
    title: '原会话标题',
    rootMessageId: 'u1',
    messages: [
      user('u1', 'alpha question text', [
        { id: 'f1', serverId: null, name: 'report-needle.pdf', size: 1, isImage: false, mimeType: '' },
      ]),
      reply('a1', [
        { type: 'text', text: 'Beta visible answer' },
        { type: 'thinking', thinking: 'hidden-thinking-needle' },
        { type: 'text', text: 'template-hidden-needle', isTemplate: true },
      ]),
    ],
  })
  await db.saveSession(saved)
  const [doc] = await loadSessionSearchDocs({ 'search-1': { ...saved, title: '内存新标题' } })
  assert.equal(doc?.title, '内存新标题')
  assert.match(doc?.text ?? '', /alpha question text/)
  assert.match(doc?.text ?? '', /Beta visible answer/)
  assert.match(doc?.text ?? '', /report-needle\.pdf/)
  assert.doesNotMatch(doc?.text ?? '', /hidden-thinking-needle|template-hidden-needle/)
  assert.deepEqual(
    searchSessions([doc!], 'visible').map((hit) => hit.id),
    ['search-1']
  )
})

test('合并导入保留原有会话、附件和当前更新时间，冲突会话另存且标题不加标记', async () => {
  const local = session('a1', {
    title: '本地 a1 标题',
    updatedAt: 9_999,
    messages: [user('u1', '本地内容', [
      { id: 'keep-file', serverId: null, name: 'keep.png', size: 3, isImage: true, mimeType: 'image/png' },
    ])],
  })
  await db.saveSession(local, [{ id: 'keep-file', blob: new Blob(['old'], { type: 'image/png' }) }])
  await db.saveSession(session('a0', { title: '完全无关的本地对话' }))

  await db.clearStaging()
  await importArchive(zipOf(archiveFiles({ sessions: ['a1', 'a2'] })))
  const merged = await db.mergeStaging()
  assert.equal(merged.added, 2)
  assert.equal(merged.skipped, 0)

  const all = await db.loadAllSessions()
  assert.equal(all.length, 4)
  assert.equal((await db.loadSession('a1'))?.title, '本地 a1 标题')
  assert.equal((await db.loadSession('a0'))?.title, '完全无关的本地对话')
  assert.equal(await (await db.loadFile('keep-file'))?.text(), 'old')
  const copy = all.find((item) => item.id !== 'a1' && item.title === '标题 a1')
  assert.ok(copy)
  assert.equal(copy.title.includes('副本'), false)
  assert.equal((copy.messages[0] as UserMessage).content, '问 a1')
  assert.ok(all.some((item) => item.id === 'a2'))

  // 再导入同一归档：原有冲突副本、新会话都应识别为重复，不继续变多。
  await db.clearStaging()
  await importArchive(zipOf(archiveFiles({ sessions: ['a1', 'a2'] })))
  const again = await db.mergeStaging()
  assert.deepEqual({ added: again.added, skipped: again.skipped }, { added: 0, skipped: 2 })
  assert.equal((await db.loadSessionSummaries()).length, 4)
})

test('本地会话导出再导入时按归一化内容识别为重复，不会多出一份', async () => {
  const saved = session('local-roundtrip', {
    rootMessageId: 'uuid-user',
    messages: [
      { ...user('uuid-user', '导出再导入的问题'), parentId: null, selectedChildId: 'uuid-reply' },
      { ...reply('uuid-reply', [{ type: 'text', text: '同样的回答' }]), parentId: 'uuid-user' },
    ],
  })
  await db.saveSession(saved)
  const sessionFile = toSessionFile(saved, () => null)
  await db.clearStaging()
  await importArchive(
    zipOf({
      'manifest.json': JSON.stringify({ export_format_version: 3 }),
      [`chat_sessions/${saved.id}.json`]: JSON.stringify(sessionFile),
      'chat_session_index.json': JSON.stringify([toIndexEntry(sessionFile)]),
    })
  )
  const merged = await db.mergeStaging()
  assert.deepEqual({ added: merged.added, skipped: merged.skipped }, { added: 0, skipped: 1 })
  assert.equal((await db.loadSessionSummaries()).length, 1)
})

test('合并导入遇到同 ID 不同内容的附件时保留旧原件，导入引用改用新 ID', async () => {
  await db.saveSession(
    session('local', {
      messages: [
        user('u1', '本地消息', [
          { id: 'shared', serverId: null, name: 'old.png', size: 3, isImage: true, mimeType: 'image/png' },
        ]),
      ],
    }),
    [{ id: 'shared', blob: new Blob(['OLD'], { type: 'image/png' }) }]
  )
  await db.addStagingSessions([
    session('incoming', {
      messages: [
        user('u1', '导入消息', [
          { id: 'shared', serverId: null, name: 'new.png', size: 3, isImage: true, mimeType: 'image/png' },
        ]),
      ],
    }),
  ])
  await db.saveStagingFiles([{ id: 'shared', blob: new Blob(['NEW'], { type: 'image/png' }) }])
  const merged = await db.mergeStaging()
  assert.equal(merged.added, 1)
  assert.equal(await (await db.loadFile('shared'))?.text(), 'OLD')
  const incoming = (await db.loadSession('incoming'))!
  const message = incoming.messages[0]!
  assert.equal(message.role, 'user')
  const newId = message.role === 'user' ? message.files[0]?.id : undefined
  assert.ok(newId && newId !== 'shared')
  assert.equal(await (await db.loadFile(newId!))?.text(), 'NEW')
})
