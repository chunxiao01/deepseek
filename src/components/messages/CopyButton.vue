<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useTranslate } from '@/i18n'
import { IconCheckOutline16, IconCopyOutline16 } from '@/components/base/icons'
import IconButton from '@/components/base/IconButton.vue'
import { useToastStore } from '@/stores/toast'
import { copyText } from '@/utils/clipboard'

/** 复制成功后图标换成对勾 1 秒，期间再次点击不重复复制 */
const props = defineProps<{ text: string }>()
const t = useTranslate()
const toastStore = useToastStore()
const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))

const copy = async () => {
  if (copied.value) {
    return
  }
  if (!(await copyText(props.text))) {
    toastStore.show({ key: 'copyFailed' })
    return
  }
  copied.value = true
  timer = setTimeout(() => {
    copied.value = false
  }, 1000)
}
</script>

<template>
  <IconButton
    :icon="copied ? IconCheckOutline16 : IconCopyOutline16"
    :tooltip="t('copy')"
    tooltip-placement="bottom"
    @click="copy"
  />
</template>
