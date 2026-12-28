import type { Component } from 'vue'

export type MessageMenuItem = {
  key: string
  label: string
  icon: Component
  /** 在该项上方渲染一条分隔线，用于把菜单分成若干组。 */
  divider?: boolean
  active?: boolean
  disabled?: boolean
}
