<script setup lang="ts">
import { useTranslate } from '@/i18n'
import { IconShareOutline16 } from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import { useToastStore } from '@/stores/toast'
import { copyText } from '@/utils/clipboard'

/**
 * 分享/转发：优先调用系统分享面板；浏览器或 WebView 不支持时退回复制文本，
 * 这样离线打包的 App 也能把回答发给其他应用。
 */
const props = defineProps<{
  text: string
  tooltip?: string
  size?: 'xs' | 'm' | 'xl'
  tone?: 'tertiary' | 'primary'
  /** 顶部栏的分享箭头和 20px 的新对话图标保持一致；消息底部仍用 16px。 */
  iconSize?: number
}>()
const t = useTranslate()
const toastStore = useToastStore()

const share = async () => {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: props.text })
      return
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return
      }
    }
  }
  if (await copyText(props.text)) {
    toastStore.show({ key: 'shareCopied' })
  } else {
    toastStore.show({ key: 'copyFailed' })
  }
}
</script>

<template>
  <IconButton
    :tooltip="props.tooltip ?? t('share')"
    :size="props.size ?? 'xs'"
    :tone="props.tone ?? 'tertiary'"
    tooltip-placement="bottom"
    @click="share"
  >
    <template #icon>
      <IconShareOutline16 :width="props.iconSize ?? 16" :height="props.iconSize ?? 16" />
    </template>
  </IconButton>
</template>
