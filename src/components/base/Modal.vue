<script lang="ts">
/** 当前打开的弹窗，后打开的在末尾；叠放时 Esc 只关闭最上层 */
const openModals: object[] = []
</script>

<script setup lang="ts">
import clsx from 'clsx'
import {
  Comment,
  Fragment,
  Text,
  isVNode,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useAttrs,
  useId,
  useSlots,
} from 'vue'
import { useTranslate } from '@/i18n'
import { useBackHandler } from '@/composables/useBackHandler'
import { IconCloseOutline16 } from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import styles from './Modal.module.css'

defineOptions({ inheritAttrs: false })

type Props = {
  title?: string
  /** 标题栏右侧显示关闭按钮 */
  closable?: boolean
  /** 内容区的 class */
  mainClassName?: string
  /** 旧调用方用 className 传卡片 class，与 attrs.class 合并 */
  className?: string
  onClose: () => void
}

/** 槽位里只放了 null / false / 注释时视作没有子内容，与 React children 真值判断一致 */
const hasRenderableContent = (nodes: unknown): boolean => {
  if (nodes == null || nodes === false || nodes === '') {
    return false
  }
  if (Array.isArray(nodes)) {
    return nodes.some(hasRenderableContent)
  }
  if (isVNode(nodes)) {
    if (nodes.type === Comment) {
      return false
    }
    if (nodes.type === Text) {
      return typeof nodes.children === 'string' ? nodes.children.length > 0 : true
    }
    if (nodes.type === Fragment) {
      return hasRenderableContent(nodes.children)
    }
  }
  return true
}

/** 遮罩 + 居中卡片，Esc / 点遮罩关闭；主体用默认插槽，底栏用 #footer 插槽 */
const props = defineProps<Props>()
const attrs = useAttrs()
const slots = useSlots()
const t = useTranslate()
const titleId = useId()
const dialogRef = ref<HTMLDivElement | null>(null)

const token = {}
useBackHandler(() => {
  if (openModals.at(-1) !== token) {
    return false
  }
  props.onClose()
  return true
}, 1000)
let cleanup: (() => void) | undefined
let previousFocus: HTMLElement | null = null

const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const getFocusable = (): HTMLElement[] => {
  const dialog = dialogRef.value
  if (!dialog) {
    return []
  }
  return Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector)).filter(
    (element) => element.getClientRects().length > 0
  )
}

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  openModals.push(token)
  void nextTick(() => {
    const dialog = dialogRef.value
    if (!dialog || dialog.contains(document.activeElement)) {
      return
    }
    const target = getFocusable()[0] ?? dialog
    target.focus({ preventScroll: true })
  })
  const onKeyDown = (event: KeyboardEvent) => {
    if (openModals.at(-1) !== token) {
      return
    }
    if (event.key === 'Escape') {
      props.onClose()
      return
    }
    if (event.key !== 'Tab') {
      return
    }
    const dialog = dialogRef.value
    if (!dialog) {
      return
    }
    const focusable = getFocusable()
    if (focusable.length === 0) {
      event.preventDefault()
      dialog.focus({ preventScroll: true })
      return
    }
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || !dialog.contains(active)) {
      event.preventDefault()
      ;(event.shiftKey ? focusable.at(-1) : focusable[0])?.focus()
      return
    }
    if (!event.shiftKey && active === focusable.at(-1)) {
      event.preventDefault()
      focusable[0]?.focus()
    } else if (event.shiftKey && active === focusable[0]) {
      event.preventDefault()
      focusable.at(-1)?.focus()
    }
  }
  document.addEventListener('keydown', onKeyDown)
  cleanup = () => {
    const index = openModals.indexOf(token)
    if (index !== -1) {
      openModals.splice(index, 1)
    }
    document.removeEventListener('keydown', onKeyDown)
    if (previousFocus?.isConnected) {
      previousFocus.focus({ preventScroll: true })
    }
    previousFocus = null
  }
})
onBeforeUnmount(() => cleanup?.())

const onOverlayMousedown = (event: MouseEvent) => {
  if (event.target === event.currentTarget) {
    props.onClose()
  }
}

const contentClass = () =>
  clsx(styles.content, props.className, attrs.class as string | undefined)
</script>

<template>
  <Teleport to="body">
    <div
      :class="styles.overlay"
      @mousedown="onOverlayMousedown"
    >
      <div
        ref="dialogRef"
        :class="contentClass()"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
      >
        <div :class="styles.header">
          <div
            :id="titleId"
            :class="styles.title"
          >{{ props.title }}</div>
          <IconButton
            v-if="props.closable"
            :class="styles.close"
            tone="primary"
            :icon="IconCloseOutline16"
            :aria-label="t('close')"
            @click="props.onClose"
          />
        </div>
        <div
          v-if="hasRenderableContent(slots.default?.())"
          :class="clsx(styles.main, props.mainClassName)"
        >
          <slot />
        </div>
        <div
          v-if="$slots.footer"
          :class="styles.footer"
        >
          <slot name="footer" />
        </div>
      </div>
    </div>
  </Teleport>
</template>
