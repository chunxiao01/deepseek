<script setup lang="ts">
import { computed } from 'vue'
import { useToggleIconAnimation } from '@/composables/useToggleIconAnimation'
import { GLOBE_ICON } from './toggleIconAnimation'

/** 智能搜索开关图标：球体轮廓保持不动，三条经线依次滑过并回到原位。 */
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: false })

const frame = useToggleIconAnimation(() => props.active, GLOBE_ICON.lastFrame, GLOBE_ICON.fps)
const meridians = computed(() => {
  const index = frame.value
  return [
    {
      d: GLOBE_ICON.meridian0[index] ?? GLOBE_ICON.meridian0[0],
      opacity: (GLOBE_ICON.opacity0[index] ?? 100) / 100,
    },
    {
      d: GLOBE_ICON.meridian1[index] ?? GLOBE_ICON.meridian1[0],
      opacity: (GLOBE_ICON.opacity1[index] ?? 100) / 100,
    },
    {
      d: GLOBE_ICON.meridian2[index] ?? GLOBE_ICON.meridian2[0],
      opacity: (GLOBE_ICON.opacity2[index] ?? 100) / 100,
    },
  ]
})
</script>

<template>
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
    <path
      :d="GLOBE_ICON.staticPaths[0]"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path
      :d="GLOBE_ICON.staticPaths[1]"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path
      v-for="(meridian, index) in meridians"
      :key="index"
      :d="meridian.d"
      :opacity="meridian.opacity"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>
