<script setup lang="ts">
import clsx from 'clsx'
import type { CSSProperties } from 'vue'
import { IconLinkOutline14 } from '@/components/base/icons'
import FallbackImage from './FallbackImage.vue'
import styles from './SiteLogo.module.css'

defineProps<{
  url: string | null
  className?: string
  style?: CSSProperties
}>()

const imgClassName = styles.img ?? ''
const skeletonClassName = styles.placeholder ?? ''
</script>

<template>
  <FallbackImage
    :key="url ?? ''"
    :src="url ?? ''"
    :class-name="clsx(styles.logo, className)"
    :img-class-name="imgClassName"
    :skeleton-class-name="skeletonClassName"
    :fallback-class-name="clsx(styles.placeholder, styles.fallback)"
    :style="style"
  >
    <IconLinkOutline14 />
  </FallbackImage>
</template>
