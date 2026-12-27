<script setup lang="ts">
import { computed } from 'vue'
import { useToggleIconAnimation } from '@/composables/useToggleIconAnimation'
import { THINK_ICON } from './toggleIconAnimation'

/** 深度思考开关图标：选中时两条轨道先后收拢再复位，中心圆点同步缩放（不做整图自转/翻转）。 */
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: false })

const frame = useToggleIconAnimation(() => props.active, THINK_ICON.lastFrame, THINK_ICON.fps)
const ring1 = computed(() => THINK_ICON.ring1[frame.value] ?? THINK_ICON.ring1[0])
const ring2 = computed(() => THINK_ICON.ring2[frame.value] ?? THINK_ICON.ring2[0])
const dotRadius = computed(() => THINK_ICON.dotRadius[frame.value] ?? THINK_ICON.dotRadius[0])
</script>

<template>
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
    <path
      :d="ring1"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path
      :d="ring2"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <circle cx="8" cy="8" :r="dotRadius" fill="currentColor" />
  </svg>
</template>
