import type { Component } from 'vue'

export type MenuOption = {
  key: string
  label: string
  /** 图标组件对象（icons 导出的 .vue 组件），例如 `icon: IconEditOutline16` */
  icon: Component
  danger?: boolean
  onSelect: () => void
}

export type SelectOption<T extends string> = { value: T; label: string; lang?: string }

export type TooltipPlacement = 'top' | 'bottom'

export type SelectMessageVersion = (messageId: string, anchorTop: number) => void
