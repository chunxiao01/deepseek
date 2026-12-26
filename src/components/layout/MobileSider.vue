<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { closeMobileSider, useMobileSiderStore } from '@/stores/mobileSider'
import Sider from './Sider.vue'
import styles from './Sider.module.css'

/** 移动端抽屉：浮在页面上方，点空白区域关闭。 */
const { open } = storeToRefs(useMobileSiderStore())
</script>

<template>
  <template v-if="open">
    <div :class="styles.drawerMask" @click="closeMobileSider" />
    <div :class="styles.drawer">
      <Sider mobile />
    </div>
  </template>
</template>
