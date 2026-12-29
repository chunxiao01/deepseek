import { describe, expect, it } from 'vitest'
import { shouldPauseStreamFollow, type StreamFollowState } from '@/utils/scrollFollow'

const base: StreamFollowState = {
  streaming: true,
  following: true,
  catchingUp: false,
  resumed: false,
  contentHeight: 1600,
  startContentHeight: 1000,
  viewportHeight: 800,
  scrollHeight: 1600,
}

describe('shouldPauseStreamFollow', () => {
  it('pauses after the newly streamed content reaches the viewport budget', () => {
    expect(shouldPauseStreamFollow(base)).toBe(true)
    expect(shouldPauseStreamFollow({ ...base, contentHeight: 1599, scrollHeight: 1599 })).toBe(
      false
    )
  })

  it('never pauses while not streaming, not following or manually catching up', () => {
    expect(shouldPauseStreamFollow({ ...base, streaming: false })).toBe(false)
    expect(shouldPauseStreamFollow({ ...base, following: false })).toBe(false)
    expect(shouldPauseStreamFollow({ ...base, catchingUp: true })).toBe(false)
  })

  it('keeps following to the end after the user resumes', () => {
    expect(shouldPauseStreamFollow({ ...base, resumed: true })).toBe(false)
  })

  it('does not pause when there is no scrollable overflow', () => {
    expect(
      shouldPauseStreamFollow({
        ...base,
        startContentHeight: 0,
        contentHeight: 830,
        scrollHeight: 830,
      })
    ).toBe(false)
    expect(
      shouldPauseStreamFollow({
        ...base,
        startContentHeight: 0,
        contentHeight: 1200,
        scrollHeight: 1200,
      })
    ).toBe(true)
  })

  it('requires a positive viewport height and a start measurement', () => {
    expect(shouldPauseStreamFollow({ ...base, viewportHeight: 0 })).toBe(false)
    expect(shouldPauseStreamFollow({ ...base, startContentHeight: null })).toBe(false)
  })
})
