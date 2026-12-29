/** 距底部小于该值时视为在底部。 */
export const SCROLL_BOTTOM_THRESHOLD = 40

/**
 * 流式回答自动跟随多少屏后松手。
 * 按回答期间新增内容的高度计算，达到阈值后保留当前位置，由用户决定是否回到底部。
 */
export const STREAM_FOLLOW_RATIO = 0.75

export interface StreamFollowState {
  streaming: boolean
  following: boolean
  catchingUp: boolean
  resumed: boolean
  contentHeight: number
  startContentHeight: number | null
  viewportHeight: number
  scrollHeight: number
}

/**
 * 长回答流式输出时，自动跟随一段后停止，避免用户被不断增长的正文一直拖着走。
 * 用户点击回到底部按钮或手动滚回底部后 resumed=true，本次回答剩余部分持续跟随。
 */
export const shouldPauseStreamFollow = ({
  streaming,
  following,
  catchingUp,
  resumed,
  contentHeight,
  startContentHeight,
  viewportHeight,
  scrollHeight,
}: StreamFollowState) => {
  if (
    !streaming ||
    !following ||
    catchingUp ||
    resumed ||
    startContentHeight === null ||
    viewportHeight <= 0
  ) {
    return false
  }
  const hasScrollableOverflow = scrollHeight - viewportHeight > SCROLL_BOTTOM_THRESHOLD
  if (!hasScrollableOverflow) {
    return false
  }
  const limit = Math.max(1, Math.ceil(viewportHeight * STREAM_FOLLOW_RATIO))
  return contentHeight - startContentHeight >= limit
}
