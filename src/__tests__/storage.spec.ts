// @vitest-environment node
import '../../test/setup'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { loadFile, loadSession, saveFiles, saveSession } from '@/services/storage'
import type { Session } from '@/services/chat'
import { useUploadsStore } from '@/stores/attachments'

const storageKeys = () =>
  Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))

const unique = (name: string) => `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`

const readFileRecord = (id: string) =>
  new Promise<{ id: string; blob: Blob } | undefined>((resolve, reject) => {
    const request = indexedDB.open('chat-demo')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const get = db.transaction('files', 'readonly').objectStore('files').get(id)
      get.onerror = () => reject(get.error)
      get.onsuccess = () => {
        resolve(get.result as { id: string; blob: Blob } | undefined)
        db.close()
      }
    }
  })

describe('attachment and conversation persistence', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('stores attachment originals as Blobs in IndexedDB, not localStorage', async () => {
    const id = unique('attachment')
    const blob = new Blob(['original-attachment-bytes'], { type: 'text/plain' })
    const keysBefore = storageKeys()

    await saveFiles([{ id, blob }])

    const loaded = await loadFile(id)
    expect(loaded).toBeInstanceOf(Blob)
    expect(await loaded!.text()).toBe('original-attachment-bytes')
    const raw = await readFileRecord(id)
    expect(raw?.blob).toBeInstanceOf(Blob)
    expect(await raw!.blob.text()).toBe('original-attachment-bytes')
    expect(storageKeys()).toEqual(keysBefore)
    expect(storageKeys()).not.toContain(id)

    const uploads = useUploadsStore()
    uploads.setTask(id, { status: 'uploading' })
    uploads.setTask(id, { status: 'done', serverId: 'file-server-id' })
    expect(uploads.tasks[id]).toEqual({ status: 'done', serverId: 'file-server-id' })
    // Upload queue/task state is intentionally ephemeral; Pinia state is not persisted.
    expect(storageKeys()).toEqual(keysBefore)
  })

  it('persists sessions and referenced file originals together in IndexedDB', async () => {
    const sessionId = unique('session')
    const fileId = unique('file')
    const blob = new Blob(['image-like-original'], { type: 'image/png' })
    const session: Session = {
      id: sessionId,
      title: '附件持久化测试',
      createdAt: 1,
      updatedAt: 1,
      messages: [
        {
          id: unique('message'),
          role: 'user',
          content: '带附件的提问',
          createdAt: 1,
          files: [
            {
              id: fileId,
              serverId: 'file-server-id',
              name: 'sample.png',
              size: blob.size,
              isImage: true,
              mimeType: 'image/png',
            },
          ],
        },
      ],
    }
    const keysBefore = storageKeys()

    await saveSession(session, [{ id: fileId, blob }])

    expect(await loadSession(sessionId)).toEqual(session)
    expect(await (await loadFile(fileId))!.text()).toBe('image-like-original')
    expect((await readFileRecord(fileId))?.id).toBe(fileId)
    expect(storageKeys()).toEqual(keysBefore)
  })
})
