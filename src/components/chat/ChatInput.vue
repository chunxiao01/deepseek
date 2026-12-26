<script setup lang="ts">
import { computed } from 'vue'
import ChatInputInner from './ChatInputInner.vue'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
defineOptions({ inheritAttrs: false })

const props = defineProps<{ sessionId: string | null }>()

// 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
const inputKey = computed(() => (props.sessionId === null ? 'new' : `session:${props.sessionId}`))
</script>

<template>
  <ChatInputInner :key="inputKey" :session-id="props.sessionId" />
</template>
