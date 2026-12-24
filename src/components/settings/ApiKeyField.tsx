import { defineVue, useMemo, useState } from '../../lib/vue-compat.js'
import { IconEditOutline16 } from '../base/icons.js'
import { useSettings } from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import { IconButton } from '../base/IconButton.js'
import { useApiKeyForm } from './useApiKeyForm.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './Settings.module.css'

/** API Key 的编辑状态：输入框与移动端底部的「确定」按钮共用 */
export const useApiKeyEditor = () => {
  const apiKey = useSettings((state) => state.apiKey)
  const [editing, setEditing] = useState(false)
  const form = useApiKeyForm(() => setEditing(false))
  const showInput = useMemo(() => !apiKey.value || editing.value)
  return { apiKey, editing, setEditing, form, showInput }
}

type ApiKeyEditor = ReturnType<typeof useApiKeyEditor>

/** API Key：保存后只显示掩码，点编辑按钮才能重新输入 */
export const ApiKeyField = defineVue<{ editor: ApiKeyEditor }>(['editor'], (props) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const { apiKey, editing, setEditing, form, showInput } = props.editor

  return () => (
    <div class={styles.cell}>
      <div class={styles.apiKey}>
        <div class={styles.label}>{t('apiKeyStart')}</div>
        {apiKey.value && !editing.value ? (
          <div class={styles.apiKeySaved}>
            <span class={styles.apiKeyMask}>{'*'.repeat(apiKey.value.length)}</span>
            <IconButton
              tone="primary"
              icon={<IconEditOutline16 />}
              tooltip={t('apiKeyEdit')}
              onClick={() => setEditing(true)}
            />
          </div>
        ) : (
          <div class={styles.apiKeyInput}>
            <input
              type="password"
              placeholder={t('apiKeyPlaceholder')}
              autocomplete="off"
              spellcheck={false}
              // React 原项目在 Teleport 中不会让该 input 抢占焦点；Vue 的
              // autofocus 属性则会改变首屏焦点，按原项目实际行为不设置。
              value={form.value.value}
              onInput={(event) => form.setValue((event.target as HTMLInputElement).value)}
              onKeydown={(event) => {
                if (event.key === 'Enter' && !event.isComposing) {
                  void form.submit()
                }
              }}
              onBlur={() => {
                // 修改时没输入就离开，回到已保存的状态
                if (apiKey.value && !form.value.value.trim()) {
                  setEditing(false)
                }
              }}
            />
            {!isMobile.value && form.value.value.trim() ? (
              <>
                <span class={styles.divider} />
                <button
                  type="button"
                  class={styles.confirm}
                  disabled={form.verifying.value}
                  // 保持输入框焦点
                  onMousedown={(event) => event.preventDefault()}
                  onClick={() => void form.submit()}
                >
                  {form.verifying.value ? t('apiKeyVerifying') : t('confirm')}
                </button>
              </>
            ) : null}
          </div>
        )}
        {showInput.value && form.error.value ? (
          <div class={styles.error}>{form.error.value}</div>
        ) : null}
      </div>
    </div>
  )
})

/** 移动端：输入 API Key 时在选项下方显示整行「确定」 */
export const ApiKeyConfirm = defineVue<{ editor: ApiKeyEditor }>(['editor'], (props) => {
  const t = useTranslate()
  return () => {
    const { showInput, form } = props.editor
    return showInput.value && form.value.value.trim() ? (
      <button
        type="button"
        class={styles.mobileConfirm}
        disabled={form.verifying.value}
        onMousedown={(event) => event.preventDefault()}
        onClick={() => void form.submit()}
      >
        {form.verifying.value ? t('apiKeyVerifying') : t('confirm')}
      </button>
    ) : null
  }
})
