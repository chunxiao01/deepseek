<script setup lang="ts">
/** 思考或过程性文字：左侧圆点 + 竖线，小号 markdown */
import clsx from 'clsx'
import styles from './ReplyArea.module.css'

defineProps<{ active: boolean; isLast: boolean }>()
</script>

<template>
  <div :class="clsx(styles.content, 'ds-think-content', isLast && styles.lastItem)">
    <span :class="styles.dot">
      <span :class="clsx(styles.dotInner, !active && styles.inactive)" />
    </span>
    <slot />
  </div>
</template>
