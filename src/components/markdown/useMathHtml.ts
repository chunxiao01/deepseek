import { computed, ref, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import { ensureKatex, type Katex } from '@/services/markdown'

/** renderToString 外层包裹的标签，组件自己渲染外层，这里切掉 */
const KATEX_WRAPPER = {
  inline: ['<span class="katex">', '</span>'],
  display: ['<span class="katex-display"><span class="katex">', '</span></span>'],
} as const

type MathHtmlResult = {
  html: string
  renderMode: 'katex' | 'fallback'
}

const noop = () => {}

/** KaTeX 渲染公式；出错时保留上次成功的结果（流式中公式未写完），没有则展示原文 */
export const useMathHtml = (
  input: MaybeRefOrGetter<string>,
  isInline: MaybeRefOrGetter<boolean>,
): ComputedRef<MathHtmlResult> => {
  const inputRef = computed(() => toValue(input))
  const isInlineRef = computed(() => toValue(isInline))
  let previousResult: MathHtmlResult | null = null
  const katexModule = ensureKatex()
  const katex = ref<Katex | null>(katexModule instanceof Promise ? null : katexModule)

  if (katexModule instanceof Promise) {
    katexModule.then((value) => {
      katex.value = value
    }, noop)
  }

  return computed((): MathHtmlResult => {
    if (!katex.value) {
      return { html: inputRef.value, renderMode: 'fallback' }
    }
    try {
      const [prefix, suffix] = KATEX_WRAPPER[isInlineRef.value ? 'inline' : 'display']
      const html = katex.value
        .renderToString(inputRef.value, {
          throwOnError: true,
          strict: false,
          displayMode: !isInlineRef.value,
        })
        .slice(prefix.length, -suffix.length)
      const result = { html, renderMode: 'katex' } as const
      previousResult = result
      return result
    } catch {
      return previousResult ?? { html: inputRef.value, renderMode: 'fallback' }
    }
  })
}
