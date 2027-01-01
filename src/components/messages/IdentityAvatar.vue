<script setup lang="ts">
import { computed } from 'vue'
import { useIdentityStore } from '@/stores/identity'
import type { IdentityAvatar, IdentityRole } from '@/services/identity/profile'
import deepseekLogoUrl from '../../../public/favicon.svg?url'
import styles from './IdentityAvatar.module.css'

const props = withDefaults(
  defineProps<{
    role: IdentityRole
    size?: number
    /** Translate-provided accessible name. Omit when the avatar is decorative next to a visible name. */
    label?: string
    /** Explicit avatar for archive previews; `undefined` uses the local identity store. */
    avatar?: IdentityAvatar | null
  }>(),
  { size: 32, label: '' }
)

const identityStore = useIdentityStore()
const currentAvatar = computed(() =>
  props.avatar !== undefined ? props.avatar : identityStore.profile[props.role].avatar
)
const boxStyle = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))
</script>

<template>
  <span
    :class="[styles.avatar, props.role === 'ai' ? styles.ai : styles.user]"
    :style="boxStyle"
    :role="props.label ? 'img' : undefined"
    :aria-label="props.label || undefined"
    :aria-hidden="props.label ? undefined : 'true'"
  >
    <img v-if="currentAvatar" :src="currentAvatar.dataUrl" alt="" draggable="false" />
    <svg v-else-if="props.role === 'user'" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="24" r="11" fill="currentColor" />
      <path d="M11 57c1.4-12.4 9.2-19 21-19s19.6 6.6 21 19H11Z" fill="currentColor" />
    </svg>
    <img v-else :src="deepseekLogoUrl" alt="" draggable="false" />
  </span>
</template>
