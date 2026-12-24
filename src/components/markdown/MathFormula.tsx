import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import { defineVue, useEffect, useMemo, useRef, useState } from '../../lib/vue-compat.js'
import { ensureKatex, type Katex } from '../../services/markdown/katex.js'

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
const useMathHtml = (
  input: MaybeRefOrGetter<string>,
  isInline: MaybeRefOrGetter<boolean>
): ComputedRef<MathHtmlResult> => {
  const inputRef = computed(() => toValue(input))
  const isInlineRef = computed(() => toValue(isInline))
  const previousResultRef = useRef<MathHtmlResult | null>(null)
  const katexRef = useRef(ensureKatex())
  const [katex, setKatex] = useState<Katex | null>(
    katexRef.current instanceof Promise ? null : katexRef.current
  )

  useEffect(() => {
    if (katexRef.current instanceof Promise) {
      katexRef.current.then(setKatex, noop)
    }
  }, [])

  return useMemo((): MathHtmlResult => {
    if (!katex.value) {
      return { html: inputRef.value, renderMode: 'fallback' }
    }
    try {
      const [prefix, suffix] = KATEX_WRAPPER[isInlineRef.value ? 'inline' : 'display']
      const html = katex.value
        .renderToString(inputRef.value, { throwOnError: true, strict: false, displayMode: !isInlineRef.value })
        .slice(prefix.length, -suffix.length)
      const result = { html, renderMode: 'katex' } as const
      previousResultRef.current = result
      return result
    } catch {
      return previousResultRef.current ?? { html: inputRef.value, renderMode: 'fallback' }
    }
  }, [inputRef, isInlineRef, katex])
}

export const MathBlock = defineVue<{ value: string }>(['value'], (props) => {
  const result = useMathHtml(() => props.value, false)
  return () => {
    const { html, renderMode } = result.value
    if (renderMode === 'fallback') {
      return <p class="ds-markdown-paragraph">{html}</p>
    }
    return (
      <span class="katex-display ds-markdown-math">
        <span class="katex" innerHTML={html}></span>
      </span>
    )
  }
})

export const InlineMath = defineVue<{ value: string }>(['value'], (props) => {
  const result = useMathHtml(() => props.value, true)
  return () => {
    const { html, renderMode } = result.value
    if (renderMode === 'fallback') {
      return html
    }
    return <span class="katex" innerHTML={html}></span>
  }
})
