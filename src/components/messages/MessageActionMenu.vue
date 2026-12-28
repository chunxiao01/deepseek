<script setup lang="ts">
import { computed, nextTick, ref, watch, type CSSProperties } from 'vue'
import { useDismiss } from '@/composables/useAnchoredPosition'
import { useBackHandler } from '@/composables/useBackHandler'
import type { MessageMenuItem } from './messageMenu'
import styles from './MessageActionMenu.module.css'

const props = defineProps<{
  open: boolean
  x: number
  y: number
  items: MessageMenuItem[]
}>()
const emit = defineEmits<{ select: [key: string]; close: [] }>()

const menuRef = ref<HTMLElement | null>(null)
const placed = ref(false)
const style = ref<Record<string, string>>({})

const place = () => {
  const menu = menuRef.value
  if (!menu) {
    return
  }
  const edge = 12
  const gap = 12
  const width = menu.offsetWidth
  const height = menu.offsetHeight
  const left = Math.min(
    Math.max(edge, props.x - width / 2),
    Math.max(edge, window.innerWidth - width - edge)
  )
  let top = props.y - height - gap
  if (top < edge) {
    top = Math.min(props.y + gap, window.innerHeight - height - edge)
  }
  top = Math.max(edge, top)
  style.value = { left: `${left}px`, top: `${top}px` }
  placed.value = true
}

watch(
  () => [props.open, props.x, props.y, props.items.length] as const,
  async ([open]) => {
    if (!open) {
      placed.value = false
      return
    }
    await nextTick()
    place()
  },
  { immediate: true }
)

useDismiss(
  computed(() => props.open),
  [menuRef],
  () => emit('close')
)
useBackHandler(() => {
  if (!props.open) {
    return false
  }
  emit('close')
  return true
}, 1100)

const menuStyle = computed<CSSProperties>(() => ({
  ...style.value,
  visibility: placed.value ? 'visible' : 'hidden',
}))
</script>

<template>
  <Teleport to="body">
    <Transition
      :enter-active-class="styles.menuEnterActive"
      :leave-active-class="styles.menuLeaveActive"
      :enter-from-class="styles.menuEnterFrom"
      :leave-to-class="styles.menuLeaveTo"
    >
      <div v-if="open" :class="styles.capture">
        <div
          ref="menuRef"
          role="menu"
          :class="styles.menu"
          :style="menuStyle"
          @contextmenu.prevent
        >
          <template v-for="item in items" :key="item.key">
            <div v-if="item.divider" :class="styles.divider" role="separator" />
            <button
              type="button"
              role="menuitem"
              :class="[styles.item, item.active && styles.itemActive]"
              :disabled="item.disabled"
              @click="emit('select', item.key)"
            >
              <span :class="styles.itemIcon">
                <component :is="item.icon" />
              </span>
              <span :class="styles.itemLabel">{{ item.label }}</span>
            </button>
          </template>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
