import { computed, shallowRef, watch, toValue, type MaybeRefOrGetter } from 'vue'
import type { AssistantMessage } from '@/services/chat'
import { buildReplyView, type Source } from '@/services/chat'

const sameSource = (a: Source, b: Source) =>
  a.url === b.url &&
  a.title === b.title &&
  a.siteName === b.siteName &&
  a.publishedAt === b.publishedAt &&
  a.snippet === b.snippet &&
  a.siteIcon === b.siteIcon &&
  a.index === b.index

/**
 * 将助手消息转换为界面渲染所需的回复视图数据：步骤时间线、正文、引用来源和搜索结果。
 * 来源内容未变时复用 sources 数组，避免流式文本更新绕过 Markdown 的解析节流。
 */
export const useReplyView = (
  message: MaybeRefOrGetter<AssistantMessage>,
  streaming: MaybeRefOrGetter<boolean>
) => {
  const view = computed(() => buildReplyView(toValue(message), toValue(streaming)))
  const sources = shallowRef(view.value.sources)

  // 仅来源编号、顺序或元数据变化时更新状态，普通文本增量沿用已有数组。
  watch(
    view,
    (nextView) => {
      const current = sources.value
      if (
        current !== nextView.sources &&
        (current.length !== nextView.sources.length ||
          !current.every((source, index) => sameSource(source, nextView.sources[index]!)))
      ) {
        sources.value = nextView.sources
      }
    },
    { immediate: true, flush: 'sync' }
  )

  return computed(() => ({ ...view.value, sources: sources.value }))
}
