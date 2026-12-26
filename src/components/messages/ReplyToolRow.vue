<script setup lang="ts">
/** 工具行外壳：左侧图标，右侧可换行的内容 */
import type { Component } from 'vue'
import clsx from 'clsx'
import styles from './ReplyArea.module.css'

defineProps<{ icon: Component; isLast: boolean }>()
</script>

<template>
  <div :class="clsx(styles.tool, !isLast && styles.withLine)">
    <span :class="clsx(styles.rowIcon, styles.toolIcon)"><component :is="icon" /></span>
    <div :class="styles.toolBody"><slot /></div>
  </div>
</template>
