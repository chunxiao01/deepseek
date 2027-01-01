import { BackupError } from '@/services/chat'
import type { TranslationKey, TranslationMessage } from '@/i18n'

/**
 * `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。
 * `suffix` 是主操作成功后的追加结果（例如历史已导入但身份保存失败），独立着色。
 */
export type Status =
  | (TranslationMessage & {
      error?: boolean
      reason?: TranslationKey
      suffix?: TranslationMessage & { error?: boolean }
    })
  | null

/** 导出失败附带原因：预期的错误用对应文案作原因，其他错误用错误信息。 */
export const errorStatus = (key: TranslationKey, error: unknown): Status => ({
  key,
  ...(error instanceof BackupError
    ? { reason: error.key }
    : { params: { message: error instanceof Error ? error.message : String(error) } }),
  error: true,
})
