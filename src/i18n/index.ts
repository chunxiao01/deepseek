import { storeToRefs } from 'pinia'
import { resolvePinia } from '@/stores/pinia'
import { useSettingsStore } from '@/stores/settings'
import { en } from './en.js'
import { enExtra, zhExtra } from './extra.js'
import { enIdentity, zhIdentity } from './identity.js'
import { zh } from './zh.js'

const zhMessages = { ...zh, ...zhExtra, ...zhIdentity }
const enMessages = { ...en, ...enExtra, ...enIdentity }

export type TranslationKey = keyof typeof zhMessages
export type TranslationParams = Record<string, string | number>
export type TranslationMessage = { key: TranslationKey; params?: TranslationParams }
/** 带文字链接的提示：link 跟在正文后，在新窗口打开；type 为 error 时前面带错误图标 */
export type LinkedMessage = TranslationMessage & {
  type?: 'error'
  link?: { key: TranslationKey; href: string }
}

export const isTranslationKey = (key: unknown): key is TranslationKey =>
  typeof key === 'string' && Object.hasOwn(zhMessages, key)

const createTranslate =
  (messages: Record<TranslationKey, string>) =>
  (key: TranslationKey, params?: TranslationParams): string =>
    messages[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
      const value = params?.[name]
      return typeof value === 'string' || typeof value === 'number' ? String(value) : placeholder
    })

const translators = {
  'zh-CN': createTranslate(zhMessages),
  'en-US': createTranslate(enMessages),
}

/** 返回的翻译函数在渲染 / 事件中调用时会读取响应式语言，切换语言即自动更新。 */
export const useTranslate = () => {
  const { locale } = storeToRefs(useSettingsStore(resolvePinia()))
  return (key: TranslationKey, params?: TranslationParams): string =>
    translators[locale.value](key, params)
}

export const translate = (key: TranslationKey, params?: TranslationParams): string =>
  translators[useSettingsStore(resolvePinia()).locale](key, params)
