import { inject, provide, type InjectionKey } from 'vue'

/** 渲染更新后请求滚到底部；用户上滑离开底部时由列表忽略 */
export const ScrollToBottomContext: InjectionKey<() => void> = Symbol('ScrollToBottomContext')

/** 由消息列表在 setup 中提供滚动到底部的回调。 */
export const provideScrollToBottom = (scrollToBottom: () => void) => {
  provide(ScrollToBottomContext, scrollToBottom)
}

export const useScrollToBottom = () => inject(ScrollToBottomContext, () => {})
