<script setup lang="ts">
import { useTranslate } from '@/i18n'
import type { ApiKeyEditor } from '@/composables/useApiKeyEditor'
import styles from './Settings.module.css'

/** 移动端：输入 API Key 时在选项下方显示整行「确定」 */
const props = defineProps<{ editor: ApiKeyEditor }>()

const t = useTranslate()
const { showInput, form } = props.editor
const { value: formValue, verifying, submit } = form
</script>

<template>
  <button
    v-if="showInput && formValue.trim()"
    type="button"
    :class="styles.mobileConfirm"
    :disabled="verifying"
    @mousedown.prevent
    @click="submit()"
  >
    {{ verifying ? t('apiKeyVerifying') : t('confirm') }}
  </button>
</template>
