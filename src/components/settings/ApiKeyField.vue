<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { ApiKeyEditor } from '@/composables/useApiKeyEditor'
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
const inputRef = ref<HTMLInputElement | null>(null)

/** 缺少 API Key 打开设置、或点击编辑时，直接聚焦输入框并显示焦点边框。 */
const focusInput = () => {
  if (!showInput.value) {
    return
  }
  void nextTick(() => {
    inputRef.value?.focus({ preventScroll: true })
  })
}

onMounted(focusInput)
watch(showInput, (visible) => {
  if (visible) {
    focusInput()
  }
})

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
          ref="inputRef"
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
