import type { CSSProperties } from 'vue'
import { defineVue, useState, type ReactNode } from '../../lib/vue-compat.js'

type FallbackImageProps = {
  src: string
  /** 加载失败（或 src 为空）时展示的兜底内容 */
  fallback: ReactNode
  /** 容器类名，尺寸 / 圆角 / 背景由调用方定义 */
  className: string
  imgClassName: string
  /** loading 骨架占位层类名 */
  skeletonClassName: string
  /** 兜底内容包裹层类名 */
  fallbackClassName: string
  style: CSSProperties | undefined
}

/**
 * 带加载兜底的图片：loading 骨架占位 → 成功显示 → 失败展示 fallback 内容。
 * 只提供三态行为，视觉全部由调用方类名决定。
 */
export const FallbackImage = defineVue<FallbackImageProps>(
  ['src', 'fallback', 'className', 'imgClassName', 'skeletonClassName', 'fallbackClassName', 'style'],
  (props) => {
    const [loadResult, setLoadResult] = useState<'loading' | 'error' | 'loaded'>(
      props.src ? 'loading' : 'error'
    )

    return () => (
      <div class={props.className} style={props.style}>
        {loadResult.value !== 'error' ? (
          <img
            src={props.src}
            alt=""
            onLoad={() => setLoadResult('loaded')}
            onError={() => setLoadResult('error')}
            style={{ display: loadResult.value === 'loaded' ? 'block' : 'none' }}
            class={props.imgClassName}
          />
        ) : null}
        {loadResult.value === 'error' ? (
          <div class={props.fallbackClassName}>{props.fallback}</div>
        ) : null}
        {loadResult.value === 'loading' ? <div class={props.skeletonClassName} /> : null}
      </div>
    )
  }
)
