<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import { describeReadAloudError, toggleReadAloud } from '@/services/speech'
import { useReadAloudStore, type ReadAloudStatus } from '@/stores/readAloud'
import { IconPlayMediaOutline16 } from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import { useToastStore } from '@/stores/toast'
import ReadingBars from './ReadingBars.vue'

/** 朗读按钮：未朗读时点击开始，加载中或朗读中点击停止；正文原样提交，由服务端过滤 markdown */
const props = defineProps<{ messageId: string; text: string }>()
const t = useTranslate()
const toastStore = useToastStore()
const { messageId: activeMessageId, status: readAloudStatus } = storeToRefs(useReadAloudStore())
const status = computed<ReadAloudStatus>(() =>
  activeMessageId.value === props.messageId ? readAloudStatus.value : 'idle'
)
const toggle = () => {
  toggleReadAloud(props.messageId, props.text, (error) =>
    toastStore.show(describeReadAloudError(error))
  )
}
</script>

<template>
  <IconButton
    :tooltip="status === 'idle' ? t('ttsPlay') : t('ttsStop')"
    tooltip-placement="bottom"
    @click="toggle"
  >
    <template #icon>
      <ReadingBars v-if="status !== 'idle'" :mode="status" />
      <IconPlayMediaOutline16 v-else />
    </template>
  </IconButton>
</template>
