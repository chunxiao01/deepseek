import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useApiKeyForm } from '@/composables/useApiKeyForm'
import { useSettingsStore } from '@/stores/settings'

/** API Key 的编辑状态：输入框与移动端底部的「确定」按钮共用 */
export const useApiKeyEditor = () => {
  const { apiKey } = storeToRefs(useSettingsStore())
  const editing = ref(false)
  const form = useApiKeyForm(() => {
    editing.value = false
  })
  const showInput = computed(() => !apiKey.value || editing.value)
  const setEditing = (value: boolean) => {
    editing.value = value
  }
  return { apiKey, editing, setEditing, form, showInput }
}

export type ApiKeyEditor = ReturnType<typeof useApiKeyEditor>
