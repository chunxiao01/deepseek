import assert from 'node:assert/strict'
import { test } from 'vitest'
import { revealAdvance } from '../src/composables/useThrottleMarkdownRender.js'

test('流式文字按帧渐进揭示，积压多时加速但仍限制单帧上限', () => {
  assert.equal(revealAdvance(0, 16), 0)
  assert.equal(revealAdvance(1, 16), 1)
  assert.ok(revealAdvance(100, 16) > 1)
  assert.ok(revealAdvance(100, 16) < 100)
  assert.equal(revealAdvance(10_000, 100), 32)
  assert.equal(revealAdvance(10, 1_000), 10)
  assert.ok(revealAdvance(100, 16, 48) > revealAdvance(100, 16))
})
