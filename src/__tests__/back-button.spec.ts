import { describe, expect, it, vi } from 'vitest'
import { handleBack, registerBackHandler } from '@/services/backButton'

describe('Android back dispatcher', () => {
  it('runs higher priority handlers first and stops after one consumes', () => {
    const calls: string[] = []
    const cleanup: (() => void)[] = []
    try {
      cleanup.push(
        registerBackHandler(() => {
          calls.push('low')
          return false
        }, 1)
      )
      cleanup.push(
        registerBackHandler(() => {
          calls.push('high')
          return true
        }, 10)
      )
      const offLater = registerBackHandler(() => {
        calls.push('later')
        return true
      }, 10)
      cleanup.push(offLater)

      expect(handleBack()).toBe(true)
      expect(calls).toEqual(['later'])

      offLater()
      expect(handleBack()).toBe(true)
      expect(calls).toEqual(['later', 'high'])

      cleanup[1]!()
      expect(handleBack()).toBe(false)
      expect(calls).toEqual(['later', 'high', 'low'])
    } finally {
      cleanup.forEach((off) => off())
    }
  })

  it('returns false when no handler consumes the back event', () => {
    const off = registerBackHandler(() => false, 5)
    try {
      expect(handleBack()).toBe(false)
    } finally {
      off()
    }
  })

  it('continues after a handler throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const offThrow = registerBackHandler(() => {
      throw new Error('boom')
    }, 20)
    const offOk = registerBackHandler(() => true, 1)

    try {
      expect(handleBack()).toBe(true)
    } finally {
      offOk()
      offThrow()
      error.mockRestore()
    }
  })
})
