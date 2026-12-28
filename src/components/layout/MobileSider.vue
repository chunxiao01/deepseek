<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useMobileSiderStore } from '@/stores/mobileSider'
import { useBackHandler } from '@/composables/useBackHandler'
import Sider from './Sider.vue'
import styles from './Sider.module.css'

/** 移动端抽屉：浮在页面上方，点空白区域关闭。 */
const mobileSiderStore = useMobileSiderStore()
const { open } = storeToRefs(mobileSiderStore)
useBackHandler(() => {
  if (!open.value) {
    return false
  }
  mobileSiderStore.closeMobileSider()
  return true
}, 800)
</script>

<template>
  <template v-if="open">
    <div :class="styles.drawerMask" @click="mobileSiderStore.closeMobileSider()" />
    <div :class="styles.drawer">
      <Sider mobile />
    </div>
  </template>
</template>
