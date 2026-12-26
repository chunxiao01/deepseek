// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDraftsStore } from '@/stores/drafts'
import { useChatStore } from '@/stores/chat'
import { newChat } from '@/services/chat'
import {
  activePartner,
  addPartner,
  removePartner,
  setActivePartner,
  updatePartner,
  usePartnersStore,
} from '@/stores/partners'
import { useSettingsStore } from '@/stores/settings'
import { useToastStore } from '@/stores/toast'
import { useMobileSiderStore } from '@/stores/mobileSider'
import { useSearchPanelStore } from '@/stores/searchPanel'
import { useSettingsDialogStore } from '@/stores/settingsDialog'
import { useUploadsStore } from '@/stores/attachments'
import { useReadAloudStore } from '@/stores/readAloud'

describe('Pinia state layer', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('settings actions persist and clamp values like the original service', () => {
    const store = useSettingsStore()
    store.setLocale('en-US')
    expect(store.locale).toBe('en-US')
    expect(localStorage.getItem('chat-demo:locale')).toBe('en-US')

    store.setContextLimit(1_000_000)
    store.setCompactThreshold(950_000)
    store.setContextLimit(8_000)
    expect(store.contextLimit).toBe(8_000)
    expect(store.compactThreshold).toBe(7_999)
    expect(localStorage.getItem('chat-demo:compact-threshold')).toBe('7999')

    store.setCompactRetainPercent(99)
    expect(store.compactRetainPercent).toBe(50)
    expect(store.compactRetainTokens()).toBe(Math.max(1, Math.round((8000 * 50) / 100)))
    store.resetContextSettings()
    expect(store.safetyCheck).toBe(true)
    expect(store.autoCompact).toBe(true)
    expect(store.contextLimit).toBe(1_000_000)
    expect(store.compactThreshold).toBe(900_000)
    expect(store.compactRetainPercent).toBe(16)
  })

  it('partners are replaced immutably, persisted, and invalidated on removal', () => {
    const store = usePartnersStore()
    const before = store.partners
    const partner = addPartner()
    expect(store.partners).not.toBe(before)
    expect(store.partners).toHaveLength(1)
    updatePartner(partner.id, { name: '代码搭档', systemPrompt: '你是代码审查搭档' })
    expect(store.partners[0]?.name).toBe('代码搭档')
    setActivePartner(partner.id)
    expect(activePartner()?.id).toBe(partner.id)
    expect(localStorage.getItem('chat-demo:partner-active')).toBe(partner.id)
    removePartner(partner.id)
    expect(store.partners).toHaveLength(0)
    expect(store.activeId).toBeNull()
    expect(activePartner()).toBeUndefined()
  })

  it('drafts replace Map snapshots and keep empty drafts out of state', () => {
    const store = useDraftsStore()
    const before = store.drafts
    store.setDraftText(null, '你好')
    expect(store.drafts).not.toBe(before)
    expect(store.getDraft(null).text).toBe('你好')
    store.setDraftText(null, '')
    expect(store.drafts.has(null)).toBe(false)
    expect(store.getDraft(null)).toEqual({ text: '', attachments: [] })
  })

  it('upload and read-aloud state are ordinary Pinia state', () => {
    const uploads = useUploadsStore()
    const tasks = uploads.tasks
    uploads.setTask('file-1', { status: 'done', serverId: 'server-1' })
    expect(uploads.tasks).not.toBe(tasks)
    expect(uploads.tasks['file-1']).toEqual({ status: 'done', serverId: 'server-1' })
    uploads.setTask('file-1', null)
    expect(uploads.tasks).toEqual({})

    const readAloud = useReadAloudStore()
    readAloud.start('message-1')
    expect(readAloud.messageId).toBe('message-1')
    expect(readAloud.status).toBe('loading')
    readAloud.markPlaying()
    expect(readAloud.status).toBe('playing')
    readAloud.reset()
    expect(readAloud.messageId).toBeNull()
    expect(readAloud.status).toBe('idle')
  })

  it('toast ids, message lifetime, and UI slices behave as before', () => {
    vi.useFakeTimers()
    try {
      const toast = useToastStore()
      toast.show('已保存')
      expect(toast.id).toBe(1)
      expect(toast.message).toBe('已保存')
      vi.advanceTimersByTime(2999)
      expect(toast.message).toBe('已保存')
      vi.advanceTimersByTime(1)
      expect(toast.message).toBeNull()

      const sider = useMobileSiderStore()
      sider.openMobileSider()
      expect(sider.open).toBe(true)
      sider.closeMobileSider()
      expect(sider.open).toBe(false)

      const panel = useSearchPanelStore()
      const sources = [{ url: 'https://example.com', title: 'Example', siteName: 'example.com', publishedAt: null, snippet: null, siteIcon: null, index: 1 }]
      panel.toggleSearchPanel('entry', sources)
      expect(panel.entry).toBe('entry')
      expect(panel.sources).toEqual(sources)
      panel.toggleSearchPanel('entry', sources)
      expect(panel.entry).toBeNull()
      expect(panel.sources).toEqual([])

      const dialog = useSettingsDialogStore()
      expect(dialog.ensureApiKey()).toBe(false)
      expect(dialog.open).toBe(true)
      expect(dialog.section).toBe('data')
      useSettingsStore().setApiKey('sk-test')
      dialog.closeSettings()
      expect(dialog.ensureApiKey()).toBe(true)
      expect(dialog.open).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('chat store refs stay shallow/plain and newChat resets only the active id', () => {
    const chat = useChatStore()
    const cache = { s1: { id: 's1', title: 't', createdAt: 1, updatedAt: 1, messages: [] } }
    chat.$patch({ activeId: 's1', sessionCache: cache })
    expect(chat.activeId).toBe('s1')
    expect(chat.sessionCache.s1).toBe(cache.s1)
    newChat()
    expect(chat.activeId).toBeNull()
  })
})
