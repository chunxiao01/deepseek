import { useTranslate } from '../../i18n/index.js'
import { defineVue, useEffect, useMemo, useRef, useState } from '../../lib/vue-compat.js'
import { useTheme } from '../../app/theme.js'
import { renderMermaid } from '../../services/markdown/mermaid.js'

/** 流式绘制最新内容、保留上次有效图；回答结束后才显示渲染错误。 */
export const MermaidDiagram = defineVue<{ code: string; loading: boolean }>(
  ['code', 'loading'],
  (props) => {
    const t = useTranslate()
    const theme = useTheme()
    const dark = useMemo(() => theme.value === 'dark', [theme])
    const loading = useMemo(() => props.loading, [props.loading])
    const [result, setResult] = useState({ svg: '', failedCode: null as string | null })
    const latestCodeRef = useRef(props.code)
    // 流式阶段从 ref 取最新文本，避免每个片段都取消绘制；结束后立即绘制完整内容。
    const finalCode = useMemo(() => (loading.value ? null : props.code), [loading, props.code])

    useEffect(() => {
      let cancelled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      let previousCode: string | undefined
      let displayedCode: string | undefined
      const isDark = dark.value
      const isLoading = loading.value

      const draw = async (input: string) => {
        if (input === displayedCode || cancelled) {
          return
        }
        const svg = await renderMermaid(input, isDark, () => cancelled)
        if (svg && !cancelled) {
          displayedCode = input
          setResult({ svg, failedCode: null })
        }
      }

      const renderLatest = async () => {
        const input = latestCodeRef.current
        if (input !== previousCode) {
          previousCode = input
          try {
            await draw(input)
          } catch {
            if (!cancelled) {
              if (isLoading) {
                // 流式片段的末行可能包含未完成的节点，仅绘制前面的完整行。
                const text = input.trimEnd()
                const lineEnd = Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'))
                const prefix = text.slice(0, Math.max(0, lineEnd))
                // 已显示的内容覆盖当前前缀时保持图形。
                if (prefix && !displayedCode?.startsWith(prefix)) {
                  try {
                    await draw(prefix)
                  } catch {
                    // 前缀也可能尚未构成完整语法，保留已有图。
                  }
                }
              } else {
                setResult({ svg: '', failedCode: input })
              }
            }
          }
        }
        // 当前帧结束后绘制最新片段，连续输入合并为一次绘制。
        if (!cancelled && isLoading) {
          timer = setTimeout(renderLatest, 100)
        }
      }

      void renderLatest()
      return () => {
        cancelled = true
        clearTimeout(timer)
      }
    }, [dark, loading, finalCode])

    return () => {
      latestCodeRef.current = props.code
      if (!props.code.trim() || !result.value.svg) {
        return (
          <div class="md-mermaid-status" role="status">
            {!props.loading && !props.code.trim()
              ? t('mermaidEmpty')
              : !props.loading && result.value.failedCode === props.code
                ? t('mermaidRenderFail')
                : t('mermaidLoading')}
          </div>
        )
      }

      return <div class="md-mermaid-diagram" innerHTML={result.value.svg} />
    }
  }
)
