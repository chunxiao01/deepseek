import { useTranslate } from '../../i18n/index.js'
import { defineVue, useEffect, useMemo, useReducer, useState } from '../../lib/vue-compat.js'
import Prism from 'prismjs'
import {
  getHighlightLang,
  isHighlightLoaded,
  loadHighlight,
} from '../../services/markdown/highlight.js'
import { IconCheckOutline16, IconCopyOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import { copyText } from '../../utils/clipboard.js'
import { MermaidDiagram } from './MermaidDiagram.js'
import styles from './CodeBlock.module.css'

/** 代码块标题栏：左侧语言名，右侧复制 */
const CodeInfoRow = defineVue<{
  code: string
  infostring: string
  showDiagram: boolean
  onToggleDiagram?: () => void
}>(['code', 'infostring', 'showDiagram', 'onToggleDiagram'], (props) => {
  const t = useTranslate()
  const [copied, setCopied] = useState(false)
  return () => (
    <div class={styles.container}>
      {props.onToggleDiagram ? (
        <div class="md-code-block-switch" aria-label={t('mermaidSwitchLabel')}>
          <button
            type="button"
            class={styles.button}
            aria-pressed={props.showDiagram}
            onClick={() => !props.showDiagram && props.onToggleDiagram?.()}
          >
            {t('mermaidDiagram')}
          </button>
          <button
            type="button"
            class={styles.button}
            aria-pressed={!props.showDiagram}
            onClick={() => props.showDiagram && props.onToggleDiagram?.()}
          >
            {t('mermaidCode')}
          </button>
        </div>
      ) : (
        <span class={styles.name}>{props.infostring}</span>
      )}
      <button
        type="button"
        class={styles.button}
        onClick={async () => {
          if (!(await copyText(props.code))) {
            showToast({ key: 'copyFailed' })
            return
          }
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied.value ? <IconCheckOutline16 /> : <IconCopyOutline16 />}
        <span>{t(copied.value ? 'copied' : 'copy')}</span>
      </button>
    </div>
  )
})

/** 代码块：语言包按需加载，不支持或尚未加载的语言按纯文本显示 */
export const CodeBlock = defineVue<{ code: string; infostring: string; loading?: boolean }>(
  ['code', 'infostring', 'loading'],
  (props) => {
    const isMermaid = useMemo(() => props.infostring.toLowerCase() === 'mermaid')
    const [showDiagram, setShowDiagram] = useState(true)
    // 语言包注册在全局 Prism 上，每次渲染直接判断；加载完成后触发一次重渲染
    const [version, rerender] = useReducer((n: number) => n + 1, 0)
    const lang = useMemo(() => getHighlightLang(props.infostring))
    const loaded = useMemo(() => {
      // Prism 语言包是模块级全局状态，rerender 后重新判断是否已加载。
      void version.value
      const currentLang = lang.value
      return currentLang !== null && isHighlightLoaded(currentLang)
    }, [lang, version])
    useEffect(() => {
      const currentLang = lang.value
      if (currentLang === null || loaded.value) {
        return
      }
      let unmounted = false
      loadHighlight(currentLang).then(() => {
        if (!unmounted) {
          rerender()
        }
      })
      return () => {
        unmounted = true
      }
    }, [lang, loaded, rerender])
    const renderedHtml = useMemo(() => {
      const currentLang = lang.value
      const name = currentLang !== null && loaded.value ? currentLang : 'plaintext'
      return Prism.highlight(props.code, Prism.languages[name]!, name)
    }, [props.code, lang, loaded])
    return () => (
      <div class="md-code-block">
        <div class="md-code-block-banner">
          <CodeInfoRow
            code={props.code}
            infostring={props.infostring}
            showDiagram={showDiagram.value}
            onToggleDiagram={isMermaid.value ? () => setShowDiagram((show) => !show) : undefined}
          />
        </div>
        {isMermaid.value && showDiagram.value ? (
          <MermaidDiagram code={props.code} loading={props.loading ?? false} />
        ) : (
          <pre innerHTML={renderedHtml.value}></pre>
        )}
      </div>
    )
  }
)
