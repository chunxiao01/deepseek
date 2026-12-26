<script setup lang="ts">
import type { Source } from '@/services/chat'
import SiteLogo from './SiteLogo.vue'
import styles from './SiteLogo.module.css'

defineProps<{ sources: Source[] }>()
</script>

<template>
  <span :class="styles.group">
    <SiteLogo
      v-for="source in sources.slice(0, 4)"
      :key="source.url"
      :url="source.siteIcon"
      :class-name="styles.thumbnail"
    />
  </span>
</template>
