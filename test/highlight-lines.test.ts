import { describe, expect, it } from 'vitest'
import { normalizeDisplayCode, splitHighlightedHtml } from '@/utils/highlightLines'

describe('normalizeDisplayCode', () => {
  it('normalizes CRLF and drops only the trailing layout newline', () => {
    expect(normalizeDisplayCode('a\r\nb\r\n')).toBe('a\nb')
    expect(normalizeDisplayCode('a\n\n')).toBe('a\n')
    expect(normalizeDisplayCode('a\nb')).toBe('a\nb')
  })
})

describe('splitHighlightedHtml', () => {
  it('keeps blank lines and empty input representable', () => {
    expect(splitHighlightedHtml('')).toEqual([''])
    expect(splitHighlightedHtml('a\n\nb')).toEqual(['a', '', 'b'])
  })

  it('closes and reopens tokens that span lines so every line is valid HTML', () => {
    expect(
      splitHighlightedHtml('<span class="token string">&quot;a\nb&quot;</span>\nc')
    ).toEqual([
      '<span class="token string">&quot;a</span>',
      '<span class="token string">b&quot;</span>',
      'c',
    ])
  })

  it('handles nested Prism tokens across line boundaries', () => {
    expect(
      splitHighlightedHtml('<span class="token tag"><span class="token attr">x\ny</span></span>')
    ).toEqual([
      '<span class="token tag"><span class="token attr">x</span></span>',
      '<span class="token tag"><span class="token attr">y</span></span>',
    ])
  })
})
