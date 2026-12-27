import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { createId } from '@/utils/id'
import { toSessionSummary, type Session, type SessionSummary } from '@/services/chat/types'
import { toSessionFile } from '@/services/history/toArchive'

/** IndexedDB 存储结构版本；新增或调整存储、索引时递增。 */
const DB_VERSION = 11

/** 文件原件按附件的本地 id 存储，所有引用同一 id 的消息共用一份；用于缩略图、打开查看，以及没有 serverId 时补传。 */
export type StoredFile = {
  id: string
  blob: Blob
}

/** 文件引用留在摘要中，删除会话时通过索引判断原件是否仍被引用。 */
type StoredSessionSummary = SessionSummary & { fileIds: string[] }

interface ChatDB extends DBSchema {
  /** 当前使用的会话，界面读写都在这里 */
  sessions: { key: string; value: Session }
  sessionSummaries: {
    key: string
    value: StoredSessionSummary
    indexes: { fileIds: string }
  }
  /** 当前使用的文件原件 */
  files: { key: string; value: StoredFile }
  /**
   * 历史导入的暂存：导入过程中会话与原件只写入这两个存储，`sessions` / `files` 保持不变；
   * 全部校验通过后在一个事务中合并进正式数据并清空暂存，失败时只清空暂存。
   */
  sessionsStaging: { key: string; value: Session }
  filesStaging: { key: string; value: StoredFile }
}

let dbPromise: Promise<IDBPDatabase<ChatDB>> | null = null

const storedSummary = (session: Session): StoredSessionSummary => ({
  ...toSessionSummary(session),
  fileIds: [
    ...new Set(
      session.messages.flatMap((message) =>
        message.role === 'user' ? message.files.map((file) => file.id) : []
      )
    ),
  ],
})

const abortTransaction = (tx: { abort(): void }) => {
  try {
    tx.abort()
  } catch {
    // 事务已因请求失败中止。
  }
}

// 每个操作拿到连接后立即创建事务；IndexedDB 按创建顺序执行范围重叠的事务，读取总能看到之前发起的写入。
const getDB = () =>
  (dbPromise ??= openDB<ChatDB>('chat-demo', DB_VERSION, {
    upgrade(db, _oldVersion, _newVersion, tx) {
      // 初始化当前格式需要的存储与索引，不迁移旧消息。
      for (const name of ['sessions', 'files', 'sessionsStaging', 'filesStaging'] as const) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' })
        }
      }
      const summaries = db.objectStoreNames.contains('sessionSummaries')
        ? tx.objectStore('sessionSummaries')
        : db.createObjectStore('sessionSummaries', { keyPath: 'id' })
      if (!summaries.indexNames.contains('fileIds')) {
        summaries.createIndex('fileIds', 'fileIds', { multiEntry: true })
      }
    },
  }).catch((error: unknown) => {
    // 打开失败后允许界面重试，避免一直复用已拒绝的 Promise。
    dbPromise = null
    throw error
  }))

export const loadSessionSummaries = async (): Promise<SessionSummary[]> =>
  (await (await getDB()).getAll('sessionSummaries')).map(toSessionSummary)

export const loadSession = async (id: string): Promise<Session | undefined> =>
  (await getDB()).get('sessions', id)

/** 读取全部会话完整内容，用于构建历史搜索索引。 */
export const loadAllSessions = async (): Promise<Session[]> => (await getDB()).getAll('sessions')

export const saveSession = async (session: Session, files: StoredFile[] = []): Promise<void> => {
  const summary = storedSummary(session)
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries', 'files'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        for (const file of files) {
          await tx.objectStore('files').put(file)
        }
        await tx.objectStore('sessions').put(session)
        await tx.objectStore('sessionSummaries').put(summary)
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 未打开的会话也可重命名，只读取该会话，原子更新详情和列表。 */
export const renameSession = async (id: string, title: string): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const sessions = tx.objectStore('sessions')
        const session = await sessions.get(id)
        if (session) {
          session.title = title
          await sessions.put(session)
          await tx.objectStore('sessionSummaries').put(storedSummary(session))
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 未打开的会话也可置顶：同一事务同步更新详情与列表摘要，不修改 updatedAt。 */
export const setSessionPinned = async (
  id: string,
  pinnedAt: number | undefined
): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const sessions = tx.objectStore('sessions')
        const session = await sessions.get(id)
        if (session) {
          if (pinnedAt === undefined) {
            delete session.pinnedAt
          } else {
            session.pinnedAt = pinnedAt
          }
          await sessions.put(session)
          await tx.objectStore('sessionSummaries').put(storedSummary(session))
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 删除会话，仅清理已无会话引用的本地原件；远端文件不删。 */
export const deleteSession = async (sessionId: string): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries', 'files'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const summaries = tx.objectStore('sessionSummaries')
        const summary = await summaries.get(sessionId)
        await tx.objectStore('sessions').delete(sessionId)
        await summaries.delete(sessionId)
        for (const id of summary?.fileIds ?? []) {
          if ((await summaries.index('fileIds').count(id)) === 0) {
            await tx.objectStore('files').delete(id)
          }
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

const putFiles = async (store: 'files' | 'filesStaging', files: StoredFile[]) => {
  if (!files.length) {
    return
  }
  const tx = (await getDB()).transaction(store, 'readwrite')
  await Promise.all([...files.map((file) => tx.store.put(file)), tx.done])
}

export const saveFiles = (files: StoredFile[]): Promise<void> => putFiles('files', files)

export const loadFile = async (id: string): Promise<Blob | undefined> =>
  (await (await getDB()).get('files', id))?.blob

/** 清空导入暂存：开始导入前清除上次中断（如关闭页面）遗留的数据，导入失败后清除本次写入。 */
export const clearStaging = async (): Promise<void> => {
  const tx = (await getDB()).transaction(['sessionsStaging', 'filesStaging'], 'readwrite')
  await Promise.all([
    tx.objectStore('sessionsStaging').clear(),
    tx.objectStore('filesStaging').clear(),
    tx.done,
  ])
}

export const addStagingSessions = async (sessions: Session[]): Promise<void> => {
  if (!sessions.length) {
    return
  }
  const tx = (await getDB()).transaction('sessionsStaging', 'readwrite')
  await Promise.all([...sessions.map((session) => tx.store.add(session)), tx.done])
}

export const saveStagingFiles = (files: StoredFile[]): Promise<void> =>
  putFiles('filesStaging', files)

/** 回填 MIME，保留归档中的 isImage 标识。 */
export const updateStagingFileTypes = async (
  types: ReadonlyMap<string, string>,
  sessionIds: ReadonlySet<string>
): Promise<void> => {
  if (sessionIds.size === 0) {
    return
  }
  const tx = (await getDB()).transaction('sessionsStaging', 'readwrite')
  await Promise.all([
    (async () => {
      try {
        for (const id of sessionIds) {
          const session = await tx.store.get(id)
          if (!session) {
            continue
          }
          let changed = false
          for (const message of session.messages) {
            if (message.role !== 'user') {
              continue
            }
            for (const file of message.files) {
              const type = types.get(file.id) ?? ''
              if (file.mimeType !== type) {
                file.mimeType = type
                changed = true
              }
            }
          }
          if (changed) {
            await tx.store.put(session)
          }
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/**
 * 导入完成后用暂存替换正式数据：同一事务中替换会话、摘要和原件，并清空暂存。
 * 逐条游标复制，同一时间只读取一条记录；事务失败时整体回滚，正式数据不变。
 */
export const commitStaging = async (): Promise<SessionSummary[]> => {
  const summaries: SessionSummary[] = []
  const tx = (await getDB()).transaction(
    ['sessions', 'sessionSummaries', 'files', 'sessionsStaging', 'filesStaging'],
    'readwrite'
  )
  const move = async (from: 'sessionsStaging' | 'filesStaging', to: 'sessions' | 'files') => {
    try {
      const target = tx.objectStore(to)
      await target.clear()
      if (to === 'sessions') {
        await tx.objectStore('sessionSummaries').clear()
      }
      for (
        let cursor = await tx.objectStore(from).openCursor();
        cursor;
        cursor = await cursor.continue()
      ) {
        await target.put(cursor.value)
        if (to === 'sessions') {
          const summary = storedSummary(cursor.value as Session)
          await tx.objectStore('sessionSummaries').put(summary)
          summaries.push(toSessionSummary(summary))
        }
      }
      await tx.objectStore(from).clear()
    } catch (error) {
      // 同步抛出的错误不会让事务自动回滚，需显式中止，避免只提交清空和部分移入。
      abortTransaction(tx)
      throw error
    }
  }
  await Promise.all([move('sessionsStaging', 'sessions'), move('filesStaging', 'files'), tx.done])
  // 直接返回本次提交的列表，调用方无需在替换成功后再发起可能失败的读取。
  return summaries
}

const sameFileContent = async (a: Blob, b: Blob): Promise<boolean> => {
  if (a.size !== b.size) {
    return false
  }
  const [left, right] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()])
  const leftBytes = new Uint8Array(left)
  const rightBytes = new Uint8Array(right)
  for (let i = 0; i < leftBytes.length; i++) {
    if (leftBytes[i] !== rightBytes[i]) {
      return false
    }
  }
  return true
}

/** 键顺序无关的会话内容比较，用于识别重复导入。 */
const canonicalValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(canonicalValue)
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, canonicalValue((value as Record<string, unknown>)[key])])
    )
  }
  return value
}

const sessionFingerprint = (session: Session) => {
  // 用导出格式做归一化比较：导出会把消息 ID 重新编号，并丢掉仅本地存在的字段；
  // 本地原文与导出再导入的版本只有经过同一套转换后才能可靠识别为同一会话。
  try {
    const normalized = toSessionFile(session, () => null)
    return JSON.stringify(canonicalValue({ ...normalized, id: undefined }))
  } catch {
    return null
  }
}

/** 文件内容冲突时给导入附件换新 ID，并同步改写导入会话里的引用。 */
const remapSessionFiles = (session: Session, ids: ReadonlyMap<string, string>): Session => {
  if (ids.size === 0) {
    return session
  }
  let changed = false
  const messages = session.messages.map((message) => {
    if (message.role !== 'user' || message.files.length === 0) {
      return message
    }
    let filesChanged = false
    const files = message.files.map((file) => {
      const nextId = ids.get(file.id)
      if (nextId === undefined || nextId === file.id) {
        return file
      }
      filesChanged = true
      return { ...file, id: nextId }
    })
    if (!filesChanged) {
      return message
    }
    changed = true
    return { ...message, files }
  })
  return changed ? { ...session, messages } : session
}

export type MergeStagingResult = {
  /** 合并完成后的完整摘要列表 */
  summaries: SessionSummary[]
  /** 新增的会话数，包含因 ID 冲突而另存一份的导入会话 */
  added: number
  /** 与本地内容完全一致而跳过的会话数 */
  skipped: number
}

/**
 * 把暂存的导入数据合并进正式数据，不清理任何已有会话或附件。
 *
 * - 会话 ID 不存在：直接加入；
 * - 会话 ID 相同且内容一致：跳过，重复导入同一备份不会产生更多副本；
 * - 会话 ID 相同但内容不同：本地保持不动，导入版本分配新 ID 后一并保留（标题不加标记）；
 * - 文件 ID 相同且内容一致：复用已有原件；内容不同：导入版本换新 ID 并改写引用，原文件不动。
 * 所有写入在一个读写事务中完成，失败时正式数据不变。
 */
export const mergeStaging = async (): Promise<MergeStagingResult> => {
  const connection = await getDB()
  const existingFileIds = new Set((await connection.getAllKeys('files')).map(String))
  const stagedFileIds = (await connection.getAllKeys('filesStaging')).map(String)
  const usedFileIds = new Set([...existingFileIds, ...stagedFileIds])
  const fileIdRemap = new Map<string, string>()
  // 文件内容比较需要把 Blob 读出来，不能放在事务里 await，否则事务会提前结束。
  for (const id of stagedFileIds) {
    if (!existingFileIds.has(id)) {
      continue
    }
    const [existing, staged] = await Promise.all([
      connection.get('files', id),
      connection.get('filesStaging', id),
    ])
    if (!existing || !staged || (await sameFileContent(existing.blob, staged.blob))) {
      continue
    }
    let nextId = createId()
    while (usedFileIds.has(nextId)) {
      nextId = createId()
    }
    usedFileIds.add(nextId)
    fileIdRemap.set(id, nextId)
  }

  const existingSessions = await connection.getAll('sessions')
  const existingSessionIds = new Set(existingSessions.map((session) => session.id))
  // 内容指纹用于识别重复导入：同 ID 冲突另存的副本没有改标题，再次导入同一归档时仍能认出来。
  const existingFingerprints = new Set(
    existingSessions.map(sessionFingerprint).filter((value): value is string => value !== null)
  )
  const stagedSessionIds = (await connection.getAllKeys('sessionsStaging')).map(String)
  const usedSessionIds = new Set([...existingSessionIds, ...stagedSessionIds])
  const tx = connection.transaction(
    ['sessions', 'sessionSummaries', 'files', 'sessionsStaging', 'filesStaging'],
    'readwrite'
  )
  const sessionsStore = tx.objectStore('sessions')
  const summariesStore = tx.objectStore('sessionSummaries')
  const filesStore = tx.objectStore('files')
  let added = 0
  let skipped = 0
  let summaries: SessionSummary[] = []
  try {
    // 先处理原件：只新增缺少的文件，或写入冲突后换新 ID 的导入文件。
    for (
      let fileCursor = await tx.objectStore('filesStaging').openCursor();
      fileCursor;
      fileCursor = await fileCursor.continue()
    ) {
      const staged = fileCursor.value
      const nextId = fileIdRemap.get(staged.id)
      if (nextId !== undefined) {
        await filesStore.put({ id: nextId, blob: staged.blob })
      } else if (!existingFileIds.has(staged.id)) {
        await filesStore.put(staged)
      }
    }

    for (
      let sessionCursor = await tx.objectStore('sessionsStaging').openCursor();
      sessionCursor;
      sessionCursor = await sessionCursor.continue()
    ) {
      const candidate = remapSessionFiles(sessionCursor.value, fileIdRemap)
      const fingerprint = sessionFingerprint(candidate)
      const idTaken = existingSessionIds.has(candidate.id)
      if (fingerprint !== null && existingFingerprints.has(fingerprint)) {
        skipped += 1
        continue
      }
      if (fingerprint !== null) {
        existingFingerprints.add(fingerprint)
      }
      let nextId = candidate.id
      if (idTaken) {
        nextId = createId()
        while (usedSessionIds.has(nextId)) {
          nextId = createId()
        }
        usedSessionIds.add(nextId)
      }
      existingSessionIds.add(nextId)
      const merged = nextId === candidate.id ? candidate : { ...candidate, id: nextId }
      await sessionsStore.put(merged)
      await summariesStore.put(storedSummary(merged))
      added += 1
    }

    await tx.objectStore('sessionsStaging').clear()
    await tx.objectStore('filesStaging').clear()
    summaries = (await summariesStore.getAll()).map(toSessionSummary)
    await tx.done
  } catch (error) {
    abortTransaction(tx)
    throw error
  }
  return { summaries, added, skipped }
}

/** 本地存储失败不打断对话，只在控制台留痕 */
export const reportStorageError = (action: string) => (error: unknown) => {
  console.error(`[storage] ${action} failed`, error)
}
