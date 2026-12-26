// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUploadsStore } from '@/stores/attachments'
import { useDraftsStore } from '@/stores/drafts'

const waitFor = async (condition: () => boolean, timeout = 3000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('Timed out waiting for test condition')
}

describe('attachment upload failure and cancellation cleanup', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('cancels an in-flight upload, removes its task, and allows a later retry', async () => {
    const id = `cancel-${Date.now()}`
    const file = new File(['hello'], 'cancel.txt', { type: 'text/plain' })
    const fetchMock = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal
          if (signal?.aborted) {
            reject(new DOMException('The operation was aborted.', 'AbortError'))
            return
          }
          signal?.addEventListener(
            'abort',
            () => reject(new DOMException('The operation was aborted.', 'AbortError')),
            { once: true },
          )
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const uploads = useUploadsStore()
      const pending = uploads.uploadAttachment('key', id, file, file.name, false)
      await waitFor(() => fetchMock.mock.calls.length === 1)
      expect(uploads.tasks[id]).toEqual({ status: 'uploading' })

      uploads.cancelUpload(id)
      await expect(pending).rejects.toBeDefined()
      expect(uploads.tasks[id]).toBeUndefined()
      expect(Object.keys(uploads.tasks)).not.toContain(id)

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'file_after_cancel' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      await expect(uploads.uploadAttachment('key', id, file, file.name, false)).resolves.toBe(
        'file_after_cancel',
      )
      expect(uploads.tasks[id]).toEqual({ status: 'done', serverId: 'file_after_cancel' })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('records a network failure as an error task and clears it after a successful retry', async () => {
    const id = `network-${Date.now()}`
    const file = new File(['hello'], 'network.txt', { type: 'text/plain' })
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'file_retried' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const uploads = useUploadsStore()
      await expect(uploads.uploadAttachment('key', id, file, file.name, false)).rejects.toBeDefined()
      expect(uploads.tasks[id]).toMatchObject({
        status: 'error',
        retryable: true,
        error: { key: 'uploadFileStatusFailed' },
      })

      await expect(uploads.uploadAttachment('key', id, file, file.name, false)).resolves.toBe(
        'file_retried',
      )
      expect(uploads.tasks[id]).toEqual({ status: 'done', serverId: 'file_retried' })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('rejects unsupported, oversized, and too-many files before creating draft attachments', () => {
    const drafts = useDraftsStore()
    const uploads = useUploadsStore()
    const fakeFile = (name: string, size: number) =>
      ({ name, size, type: 'text/plain' }) as unknown as File

    expect(drafts.addDraftFiles(null, [fakeFile('malware.exe', 10)], 'key')).toEqual({
      key: 'uploadUnsupportedFormat',
    })
    expect(drafts.addDraftFiles(null, [fakeFile('large.txt', 33 * 1024 * 1024)], 'key')).toEqual({
      key: 'uploadMaxMBSize',
      params: { size: 32 },
    })
    expect(
      drafts.addDraftFiles(
        null,
        Array.from({ length: 51 }, (_, index) => fakeFile(`file-${index}.txt`, 1)),
        'key',
      ),
    ).toEqual({ key: 'uploadMaxFiles', params: { count: 50 } })

    expect(drafts.drafts.has(null)).toBe(false)
    expect(drafts.getDraft(null)).toEqual({ text: '', attachments: [] })
    expect(uploads.tasks).toEqual({})
  })
})
