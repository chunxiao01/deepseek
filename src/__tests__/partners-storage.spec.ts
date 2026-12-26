// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const PARTNERS_KEY = 'chat-demo:partners'
const ACTIVE_KEY = 'chat-demo:partner-active'

describe('partners localStorage compatibility', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.resetModules()
  })

  it('reads legacy keys, normalizes fields, and drops invalid entries', async () => {
    localStorage.setItem(
      PARTNERS_KEY,
      JSON.stringify([
        {
          id: 'legacy-id',
          name: '旧搭档',
          systemPrompt: '系统提示',
          phi: '后指令',
          greeting: '你好',
          unknownLegacyField: true,
        },
        { id: '', name: '缺少 id' },
        { id: 'partial', name: 42 },
        null,
      ]),
    )
    localStorage.setItem(ACTIVE_KEY, 'legacy-id')
    const { usePartnersStore } = await import('@/stores/partners')
    const store = usePartnersStore()

    expect(store.partners).toEqual([
      {
        id: 'legacy-id',
        name: '旧搭档',
        systemPrompt: '系统提示',
        phi: '后指令',
        greeting: '你好',
      },
      { id: 'partial', name: '', systemPrompt: '', phi: '', greeting: '' },
    ])
    expect(store.activeId).toBe('legacy-id')
  })

  it('falls back to empty state for invalid JSON or a missing active partner', async () => {
    localStorage.setItem(PARTNERS_KEY, '{not-json')
    localStorage.setItem(ACTIVE_KEY, 'missing')
    const { usePartnersStore } = await import('@/stores/partners')
    const store = usePartnersStore()
    expect(store.partners).toEqual([])
    expect(store.activeId).toBeNull()
  })

  it('writes the same keys and JSON shape as the original Zustand store', async () => {
    const { usePartnersStore } = await import('@/stores/partners')
    const store = usePartnersStore()
    const partner = store.addPartner()
    store.updatePartner(partner.id, {
      name: '代码搭档',
      systemPrompt: '系统提示',
      phi: '后指令',
      greeting: '你好',
    })

    const rawPartners = localStorage.getItem(PARTNERS_KEY)
    expect(rawPartners).not.toBeNull()
    expect(JSON.parse(rawPartners!)).toEqual([
      {
        id: partner.id,
        name: '代码搭档',
        systemPrompt: '系统提示',
        phi: '后指令',
        greeting: '你好',
      },
    ])
    expect(Object.keys(JSON.parse(rawPartners!)[0])).toEqual([
      'id',
      'name',
      'systemPrompt',
      'phi',
      'greeting',
    ])
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull()

    store.setActivePartner(partner.id)
    expect(localStorage.getItem(ACTIVE_KEY)).toBe(partner.id)

    store.setActivePartner(null)
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull()

    store.removePartner(partner.id)
    expect(JSON.parse(localStorage.getItem(PARTNERS_KEY)!)).toEqual([])
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull()
  })
})
