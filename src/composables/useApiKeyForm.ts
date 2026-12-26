import { computed, ref } from 'vue'
import { ApiError, verifyApiKey } from '@/services/api'
import { classifyApiError } from '@/services/api'
import { useSettingsStore } from '@/stores/settings'
import { useTranslate } from '@/i18n'

/** 输入 API Key 后先用 GET /models 校验，通过才保存 */
export const useApiKeyForm = (onSaved?: () => void) => {
  const t = useTranslate()
  const settingsStore = useSettingsStore()
  const value = ref('')
  const verifying = ref(false)
  const failure = ref<{ cause: unknown } | null>(null)
  const setValue = (next: string) => {
    value.value = next
  }
  const error = computed(() => {
    const cause = failure.value?.cause
    return failure.value === null
      ? null
      : classifyApiError(cause) === 'unauthorized'
        ? t('apiKeyInvalid')
        : classifyApiError(cause) === 'network'
          ? t('commonNetworkErrorToast')
          : t('apiKeyVerificationFailed', {
              message:
                cause instanceof ApiError && cause.localMessage
                  ? t(cause.localMessage.key, cause.localMessage.params)
                  : cause instanceof Error
                    ? cause.message
                    : String(cause),
            })
  })

  const submit = async () => {
    const apiKey = value.value.trim()
    if (!apiKey || verifying.value) {
      return
    }
    verifying.value = true
    failure.value = null
    try {
      await verifyApiKey(apiKey)
      settingsStore.setApiKey(apiKey)
      value.value = ''
      onSaved?.()
    } catch (e) {
      failure.value = { cause: e }
    } finally {
      verifying.value = false
    }
  }

  return { value, setValue, verifying, error, submit }
}
