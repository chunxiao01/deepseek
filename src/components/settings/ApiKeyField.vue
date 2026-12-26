<script lang="ts">
import { computed as vueComputed, ref as vueRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useApiKeyForm } from '@/composables/useApiKeyForm'
import { useSettingsStore } from '@/stores/settings'

/** API Key 的编辑状态：输入框与移动端底部的「确定」按钮共用 */
export const useApiKeyEditor = () => {
  const { apiKey } = storeToRefs(useSettingsStore())
  const editing = vueRef(false)
  const form = useApiKeyForm(() => {
    editing.value = false
  })
  const showInput = vueComputed(() => !apiKey.value || editing.value)
  const setEditing = (value: boolean) => {
    editing.value = value
  }
  return { apiKey, editing, setEditing, form, showInput }
}

export type ApiKeyEditor = ReturnType<typeof useApiKeyEditor>

/** 移动端整行「确定」按钮单独成 SFC，这里保留原模块的具名导出。 */
export { default as ApiKeyConfirm } from './ApiKeyConfirm.vue'
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { useIsMobile } from '@/composables/useViewport'
import { useTranslate } from '@/i18n'
import IconButton from '@/components/base/IconButton.vue'
import { IconEditOutline16 } from '@/components/base/icons'
import styles from './Settings.module.css'

/** API Key：保存后只显示掩码，点编辑按钮才能重新输入 */
const props = defineProps<{ editor: ApiKeyEditor }>()

const t = useTranslate()
const isMobile = useIsMobile()
const { apiKey, editing, setEditing, form, showInput } = props.editor
const { value: formValue, setValue, verifying, error, submit } = form

const mask = computed(() => (apiKey.value ? '*'.repeat(apiKey.value.length) : ''))

const onInput = (event: Event) => {
  setValue((event.target as HTMLInputElement).value)
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && !event.isComposing) {
    void submit()
  }
}

const onBlur = () => {
  // 修改时没输入就离开，回到已保存的状态
  if (apiKey.value && !formValue.value.trim()) {
    setEditing(false)
  }
}
</script>

<template>
  <div :class="styles.cell">
    <div :class="styles.apiKey">
      <div :class="styles.label">{{ t('apiKeyStart') }}</div>
      <div v-if="apiKey && !editing" :class="styles.apiKeySaved">
        <span :class="styles.apiKeyMask">{{ mask }}</span>
        <IconButton
          tone="primary"
          :icon="IconEditOutline16"
          :tooltip="t('apiKeyEdit')"
          @click="setEditing(true)"
        />
      </div>
      <div v-else :class="styles.apiKeyInput">
        <input
          type="password"
          :placeholder="t('apiKeyPlaceholder')"
          autocomplete="off"
          :spellcheck="false"
          :value="formValue"
          @input="onInput"
          @keydown="onKeydown"
          @blur="onBlur"
        />
        <template v-if="!isMobile && formValue.trim()">
          <span :class="styles.divider" />
          <button
            type="button"
            :class="styles.confirm"
            :disabled="verifying"
            @mousedown.prevent
            @click="submit()"
          >
            {{ verifying ? t('apiKeyVerifying') : t('confirm') }}
          </button>
        </template>
      </div>
      <div v-if="showInput && error" :class="styles.error">{{ error }}</div>
    </div>
  </div>
</template>
