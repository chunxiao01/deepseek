import clsx from 'clsx'
import {
  defineVue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from '../../lib/vue-compat.js'
import {
  IconDarkOutline16,
  IconDataOutline16,
  IconDownloadOutline16,
  IconFollowsystemOutline16,
  IconLightOutline16,
  IconLoadingOutline16,
  IconSettingsOutline16,
  IconThinkOutline16,
  IconUploadOutline14,
} from '../base/icons.js'
import {
  BackupError,
  clearHistory,
  directorySource,
  exportHistory,
  importHistory,
  inspectHistory,
  zipSource,
  type ArchiveInspection,
  type ImportSource,
} from '../../services/chat/backup.js'
import { useIsMobile } from '../../app/viewport.js'
import { DEFAULT_SYSTEM_PROMPT } from '../../services/chat/prompt.js'
import { useChatStore } from '../../services/chat/store.js'
import {
  addPartner,
  removePartner,
  setActivePartner,
  updatePartner,
  usePartners,
} from '../../services/partners.js'
import { regionCodes, getRegionName, provinces } from '../../services/location.js'
import {
  MAX_COMPACT_RETAIN_PERCENT,
  MIN_COMPACT_RETAIN_PERCENT,
  MAX_CONTEXT_LIMIT,
  MIN_CONTEXT_LIMIT,
  isChineseBrowser,
  resetContextSettings,
  setAutoCompact,
  setCompactRetainPercent,
  setCompactThreshold,
  setContextLimit,
  setLocale,
  setLocation,
  setSafetyCheck,
  setThemePreference,
  setTtsVoice,
  useSettings,
  type ThemePreference,
} from '../../services/settings.js'
import { useTranslate, type TranslationKey, type TranslationMessage } from '../../i18n/index.js'
import { formatDate } from '../../utils/format.js'
import { Button } from '../base/Button.js'
import { Checkbox } from '../base/Checkbox.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import { Switch } from '../base/Switch.js'
import { showToast } from '../base/toastState.js'
import { ApiKeyConfirm, ApiKeyField, useApiKeyEditor } from './ApiKeyField.js'
import { closeSettings, useSettingsDialog, type SettingsSection } from './settingsDialogState.js'
import styles from './Settings.module.css'

/**
 * 设置弹窗：分「通用设置」（主题、语言、朗读音色、位置）与「数据管理」（API Key、导入、导出、删除）。
 * 桌面端为居中弹窗、左侧导航；移动端为底部弹层、导航横排在内容上方
 */
export const SettingsDialog = defineVue([], () => {
  const open = useSettingsDialog((state) => state.open)
  const historyImport = useHistoryImport()
  return () => (open.value ? <SettingsContent historyImport={historyImport} /> : null)
})

const sections: { value: SettingsSection; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'general',
    label: 'settingDialogAsideGeneralOptionLabel',
    icon: <IconSettingsOutline16 />,
  },
  {
    value: 'chat',
    label: 'settingDialogAsideChatOptionLabel',
    icon: <IconThinkOutline16 />,
  },
  { value: 'partner', label: 'settingDialogAsidePartnerOptionLabel', icon: <IconThinkOutline16 /> },
  { value: 'data', label: 'settingDialogAsideDataOptionLabel', icon: <IconDataOutline16 /> },
]

const SettingsContent = defineVue<{
  historyImport: ReturnType<typeof useHistoryImport>
}>(['historyImport'], (props) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const historyImport = props.historyImport
  // 打开时按调用方指定的分组选中，之后在弹窗内切换
  const [section, setSection] = useState(() => useSettingsDialog.getState().section)
  // 切换分组不丢失正在输入的 API Key
  const apiKeyEditor = useApiKeyEditor()
  const historyDelete = useHistoryDelete()
  const replacingHistory = useChatStore((state) => state.importingHistory)
  const historyBusy = useMemo(
    () => historyImport.busy.value || historyDelete.busy.value || replacingHistory.value,
  )
  return () => (
    <>
      <Modal
        title={t('settings')}
        closable
        class={styles.dialog}
        mainClassName={styles.dialogMain}
        onClose={() => {
          if (!historyDelete.busy.value) {
            historyImport.dismiss()
            closeSettings()
          }
        }}
      >
        <div role="tablist" class={styles.navigation}>
          {sections.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={section.value === item.value}
              class={clsx(styles.navItem, section.value === item.value && styles.navItemActive)}
              onClick={() => setSection(item.value)}
            >
              {item.icon}
              {t(item.label)}
            </button>
          ))}
        </div>
        <div role="tabpanel" class={styles.content}>
          {section.value === 'general' ? (
            <>
              <ThemeSetting />
              <LocaleSetting />
              <TtsVoiceSetting />
              <LocationSetting />
            </>
          ) : section.value === 'chat' ? (
            <ChatSettings />
          ) : section.value === 'partner' ? (
            <PartnerSettings />
          ) : (
            <>
              <ApiKeyField editor={apiKeyEditor} />
              <ImportHistory historyImport={historyImport} disabled={historyBusy.value} />
              <ExportHistory disabled={historyBusy.value} />
              <SettingCell
                label={t('deleteAllSessions')}
                status={null}
                action={
                  <Button
                    variant="dangerOutlined"
                    size="m"
                    class={styles.cellButton}
                    disabled={historyBusy.value}
                    onClick={historyDelete.open}
                  >
                    {t('delete')}
                  </Button>
                }
              />
              {isMobile.value ? <ApiKeyConfirm editor={apiKeyEditor} /> : null}
            </>
          )}
        </div>
      </Modal>
      {historyImport.inspection.value ? (
        <ImportSelectionDialog historyImport={historyImport} />
      ) : null}
      {historyDelete.opened.value ? <DeleteAllConfirm historyDelete={historyDelete} /> : null}
    </>
  )
})

/** 删除确认保留在设置之上；失败可重试，成功只关闭确认弹窗。 */
const DeleteAllConfirm = defineVue<{
  historyDelete: ReturnType<typeof useHistoryDelete>
}>(['historyDelete'], (props) => {
  const t = useTranslate()
  const historyDelete = props.historyDelete
  return () => (
    <Modal
      title={t('deleteAllSessionsModalTitle')}
      class={styles.deleteConfirm}
      onClose={historyDelete.cancel}
      footer={
        <div class={styles.deleteActions} aria-busy={historyDelete.busy.value}>
          <Button
            variant="outlined"
            autofocus
            disabled={historyDelete.busy.value}
            onClick={historyDelete.cancel}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={historyDelete.busy.value}
            onClick={() => void historyDelete.confirm()}
          >
            {t(historyDelete.busy.value ? 'historyDeleting' : 'deleteAllSessions')}
          </Button>
        </div>
      }
    >
      {t('deleteAllSessionsModalDescription')}
    </Modal>
  )
})

const useHistoryDelete = () => {
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const deleting = useRef(false)

  const confirm = async () => {
    if (deleting.current) {
      return
    }
    deleting.current = true
    setBusy(true)
    try {
      await clearHistory()
      setOpened(false)
      showToast({ key: 'historyDeleted' })
    } catch {
      showToast({ key: 'historyDeleteFailed', type: 'error' })
    } finally {
      deleting.current = false
      setBusy(false)
    }
  }

  return {
    opened,
    busy,
    open: () => setOpened(true),
    cancel: () => {
      if (!deleting.current) {
        setOpened(false)
      }
    },
    confirm,
  }
}

const LocationSetting = defineVue([], () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const location = useSettings((state) => state.location)
  const province = useMemo(() => {
    const current = location.value
    return current?.region === 'CN'
      ? provinces.find((item) => item.code === current.province)
      : undefined
  })

  return () => (
    <SettingCell
      label={t('settingsLocation')}
      status={null}
      class={styles.locationCell}
      action={
        <div class={styles.locationSelectors}>
          {isChineseBrowser() ? (
            <>
              <Select
                ariaLabel={t('settingsLocationProvince')}
                class={styles.provinceSelect}
                value={province.value?.code ?? ''}
                placeholder={t('settingsLocationProvince')}
                options={provinces.map((item) => ({ value: item.code, label: item.name }))}
                onChange={(value) => {
                  if (value !== province.value?.code) {
                    setLocation({ region: 'CN', province: value })
                  }
                }}
              />
              <Select
                ariaLabel={t('settingsLocationCity')}
                class={styles.citySelect}
                value={province.value ? (location.value?.city ?? '') : ''}
                disabled={!province.value?.cities.length}
                placeholder={t('settingsLocationCity')}
                options={
                  province.value?.cities.map((item) => ({ value: item.code, label: item.name })) ??
                  []
                }
                onChange={(value) => {
                  if (province.value) {
                    setLocation({ region: 'CN', province: province.value.code, city: value })
                  }
                }}
              />
            </>
          ) : (
            <Select
              ariaLabel={t('settingsLocationRegion')}
              class={styles.regionSelect}
              value={location.value?.region ?? ''}
              placeholder={t('settingsLocationRegion')}
              options={regionCodes
                .map((code) => ({ value: code, label: getRegionName(code, locale.value) }))
                .sort((a, b) => a.label.localeCompare(b.label, locale.value))}
              onChange={(value) => setLocation({ region: value })}
            />
          )}
        </div>
      }
    />
  )
})

const LocaleSetting = defineVue([], () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  return () => (
    <SettingCell
      label={t('settingsLocalePreference')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsLocalePreference')}
          value={locale.value}
          options={[
            { value: 'zh-CN', label: t('settingsLocaleZhCN'), lang: 'zh-CN' },
            { value: 'en-US', label: t('settingsLocaleEnUS'), lang: 'en' },
          ]}
          onChange={setLocale}
        />
      }
    />
  )
})

/** 朗读音色：stella（海星，女声）/ tide（暗潮，男声） */
const TtsVoiceSetting = defineVue([], () => {
  const t = useTranslate()
  const ttsVoice = useSettings((state) => state.ttsVoice)
  return () => (
    <SettingCell
      label={t('settingsTtsVoice')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsTtsVoice')}
          value={ttsVoice.value}
          options={[
            { value: 'stella', label: t('settingsTtsVoiceStella') },
            { value: 'tide', label: t('settingsTtsVoiceTide') },
          ]}
          onChange={setTtsVoice}
        />
      }
    />
  )
})

const SwitchSetting = defineVue<{
  label: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}>(['label', 'description', 'checked', 'onChange'], (props) => {
  return () => (
    <SettingCell
      label={props.label}
      description={props.description}
      status={null}
      action={<Switch checked={props.checked} onChange={props.onChange} ariaLabel={props.label} />}
    />
  )
})

/** 数字设置：输入过程中不落盘，失焦或回车时校验并提交。 */
const NumberSetting = defineVue<{
  label: string
  description: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}>(['label', 'description', 'value', 'min', 'max', 'step', 'onChange'], (props) => {
  const t = useTranslate()
  const value = useMemo(() => props.value)
  const [draft, setDraft] = useState(String(props.value))

  useEffect(() => {
    setDraft(String(value.value))
  }, [value])

  const commit = () => {
    const parsed = Number(draft.value)
    if (draft.value.trim() === '' || !Number.isFinite(parsed)) {
      setDraft(String(value.value))
      return
    }
    const next = Math.min(props.max, Math.max(props.min, Math.round(parsed)))
    setDraft(String(next))
    props.onChange(next)
  }

  return () => (
    <SettingCell
      label={props.label}
      description={props.description}
      status={null}
      action={
        <div class={styles.numberField}>
          <input
            class={styles.numberInput}
            type="number"
            inputmode="numeric"
            aria-label={props.label}
            value={draft.value}
            min={props.min}
            max={props.max}
            step={props.step}
            onInput={(event) => setDraft((event.target as HTMLInputElement).value)}
            onBlur={commit}
            onKeydown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commit()
              }
            }}
          />
          <span class={styles.unit}>{t('settingsTokenUnit')}</span>
        </div>
      }
    />
  )
})

/** 安全审核与上下文压缩；默认值与设置层保持一致。 */
const ChatSettings = defineVue([], () => {
  const t = useTranslate()
  const safetyCheck = useSettings((state) => state.safetyCheck)
  const autoCompact = useSettings((state) => state.autoCompact)
  const contextLimit = useSettings((state) => state.contextLimit)
  const compactThreshold = useSettings((state) => state.compactThreshold)
  const compactRetainPercent = useSettings((state) => state.compactRetainPercent)

  return () => (
    <>
      <SwitchSetting
        label={t('settingsSafetyCheck')}
        description={t('settingsSafetyCheckDescription')}
        checked={safetyCheck.value}
        onChange={setSafetyCheck}
      />
      <SwitchSetting
        label={t('settingsAutoCompact')}
        description={t('settingsAutoCompactDescription')}
        checked={autoCompact.value}
        onChange={setAutoCompact}
      />
      <NumberSetting
        label={t('settingsContextLimit')}
        description={t('settingsContextLimitDescription')}
        value={contextLimit.value}
        min={MIN_CONTEXT_LIMIT}
        max={MAX_CONTEXT_LIMIT}
        step={1000}
        onChange={setContextLimit}
      />
      <NumberSetting
        label={t('settingsCompactThreshold')}
        description={t('settingsCompactThresholdDescription')}
        value={compactThreshold.value}
        min={1}
        max={contextLimit.value - 1}
        step={1000}
        onChange={setCompactThreshold}
      />
      <NumberSetting
        label={t('settingsCompactRetainPercent')}
        description={t('settingsCompactRetainPercentDescription')}
        value={compactRetainPercent.value}
        min={MIN_COMPACT_RETAIN_PERCENT}
        max={MAX_COMPACT_RETAIN_PERCENT}
        step={1}
        onChange={setCompactRetainPercent}
      />
      <div class={styles.contextActions}>
        <Button variant="outlined" size="m" onClick={resetContextSettings}>
          {t('settingsRestoreContextDefaults')}
        </Button>
      </div>
    </>
  )
})

/** 搭档设置：可选多个角色，每个角色带名称、系统提示词、历史后指令与开场白。 */
const PartnerSettings = defineVue([], () => {
  const t = useTranslate()
  const partners = usePartners((state) => state.partners)
  const activeId = usePartners((state) => state.activeId)

  return () => (
    <>
      <div class={clsx(styles.cell, styles.row)}>
        <div class={styles.text}>
          <div class={styles.label}>{t('settingDialogAsidePartnerOptionLabel')}</div>
          <div class={styles.description}>
            {t('partnerDefaultPrompt', { prompt: DEFAULT_SYSTEM_PROMPT })}
          </div>
        </div>
        <Button
          variant={activeId.value === null ? 'primary' : 'outlined'}
          size="m"
          onClick={() => setActivePartner(null)}
        >
          {activeId.value === null ? t('partnerActive') : t('partnerNone')}
        </Button>
      </div>
      {partners.value.length === 0 ? (
        <div class={styles.partnerEmpty}>{t('partnerEmpty')}</div>
      ) : null}
      {partners.value.map((partner) => (
        <div key={partner.id} class={styles.partnerCard}>
          <div class={styles.partnerHeader}>
            <input
              class={styles.partnerName}
              value={partner.name}
              placeholder={t('partnerNamePlaceholder')}
              aria-label={t('partnerName')}
              onInput={(event) =>
                updatePartner(partner.id, { name: (event.target as HTMLInputElement).value })
              }
            />
            <Button
              variant={activeId.value === partner.id ? 'primary' : 'outlined'}
              size="m"
              onClick={() => setActivePartner(partner.id)}
            >
              {activeId.value === partner.id ? t('partnerActive') : t('partnerUse')}
            </Button>
            <Button variant="dangerOutlined" size="m" onClick={() => removePartner(partner.id)}>
              {t('delete')}
            </Button>
          </div>
          <label class={styles.partnerField}>
            <span class={styles.partnerLabel}>{t('partnerSystemPrompt')}</span>
            <textarea
              class={styles.partnerInput}
              rows={3}
              value={partner.systemPrompt}
              placeholder={t('partnerSystemPromptPlaceholder')}
              onInput={(event) =>
                updatePartner(partner.id, {
                  systemPrompt: (event.target as HTMLTextAreaElement).value,
                })
              }
            />
          </label>
          <label class={styles.partnerField}>
            <span class={styles.partnerLabel}>{t('partnerPhi')}</span>
            <textarea
              class={styles.partnerInput}
              rows={2}
              value={partner.phi}
              placeholder={t('partnerPhiDescription')}
              onInput={(event) =>
                updatePartner(partner.id, { phi: (event.target as HTMLTextAreaElement).value })
              }
            />
          </label>
          <label class={styles.partnerField}>
            <span class={styles.partnerLabel}>{t('partnerGreeting')}</span>
            <textarea
              class={styles.partnerInput}
              rows={2}
              value={partner.greeting}
              placeholder={t('partnerGreetingPlaceholder')}
              onInput={(event) =>
                updatePartner(partner.id, {
                  greeting: (event.target as HTMLTextAreaElement).value,
                })
              }
            />
          </label>
        </div>
      ))}
      <div class={styles.contextActions}>
        <Button variant="outlined" size="m" onClick={() => addPartner()}>
          {t('partnerAdd')}
        </Button>
      </div>
    </>
  )
})

/** 归档体积展示：不足 1 MB 时按 KB 取整，避免出现 0 KB。 */
const formatBytes = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`

/** 导入前勾选会话；列表来自只读索引的探查结果，不解压会话正文。叠在设置弹窗上。 */
const ImportSelectionDialog = defineVue<{
  historyImport: ReturnType<typeof useHistoryImport>
}>(['historyImport'], (props) => {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  return () => {
    const historyImport = props.historyImport
    const inspection = historyImport.inspection.value
    const selected = historyImport.selected.value
    if (!inspection) {
      return null
    }
    const keyword = query.value.trim().toLowerCase()
    const visible = keyword
      ? inspection.sessions.filter((session) =>
          (session.title ?? '').toLowerCase().includes(keyword),
        )
      : inspection.sessions
    const total = inspection.sessions.length
    const visibleIds = visible.map((session) => session.id)
    const allSelected = visible.length > 0 && visible.every((session) => selected.has(session.id))
    const partiallySelected = !allSelected && visible.some((session) => selected.has(session.id))
    return (
      <Modal
        title={t('historyImportSelectTitle')}
        class={styles.importSelection}
        mainClassName={styles.importSelectionMain}
        onClose={historyImport.cancel}
        footer={
          <>
            <Button variant="outlined" size="m" autofocus onClick={historyImport.cancel}>
              {t('cancel')}
            </Button>
            <Button
              variant="dangerOutlined"
              size="m"
              disabled={selected.size === 0}
              onClick={() => void historyImport.confirm()}
            >
              {t('historyImportSelectedCount', { count: selected.size })}
            </Button>
          </>
        }
      >
        <div class={styles.importSelectionHint}>{t('historyImportSelectionHint')}</div>
        {total === 0 ? (
          <div class={styles.importSelectionHint}>{t('historyImportEmpty')}</div>
        ) : (
          <>
            <div class={styles.importSelectAll}>
              <Checkbox
                checked={allSelected}
                indeterminate={partiallySelected}
                onChange={(checked) => historyImport.toggleAll(visibleIds, checked)}
                ariaLabel={t('historyImportSelectAll')}
              />
              <span class={styles.importSelectAllLabel}>{t('historyImportSelectAll')}</span>
              <span class={styles.importSelectionCount}>
                {selected.size} / {total}
              </span>
            </div>
            <input
              type="search"
              class={styles.importSearch}
              value={query.value}
              placeholder={t('historyImportSearchPlaceholder')}
              aria-label={t('historyImportSearchPlaceholder')}
              onInput={(event) => setQuery((event.target as HTMLInputElement).value)}
            />
            {visible.length === 0 ? (
              <div class={styles.importSelectionHint}>{t('historyImportSearchEmpty')}</div>
            ) : (
              <ul class={styles.importList}>
                {visible.map((session) => {
                  const checked = selected.has(session.id)
                  const label = session.title || t('untitledChat')
                  const date = formatDate(session.updatedAt)
                  return (
                    <li key={session.id} class={styles.importItem}>
                      <Checkbox
                        checked={checked}
                        onChange={(next) => historyImport.toggle(session.id, next)}
                        ariaLabel={label}
                      />
                      <button
                        type="button"
                        class={styles.importItemBody}
                        onClick={() => historyImport.toggle(session.id, !checked)}
                      >
                        <span class={styles.importItemTitle}>{label}</span>
                        <span class={styles.importItemMeta}>
                          {t('historyImportItemMeta', {
                            messages: session.messageCount,
                            size: formatBytes(session.bytes),
                          })}
                          {date ? ` · ${date}` : ''}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </Modal>
    )
  }
})

const themeOptions: { value: ThemePreference; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'light',
    label: 'avatarMenuSettingsDialogThemeSelectLightOption',
    icon: <IconLightOutline16 />,
  },
  {
    value: 'dark',
    label: 'avatarMenuSettingsDialogThemeSelectDarkOption',
    icon: <IconDarkOutline16 />,
  },
  {
    value: 'system',
    label: 'avatarMenuSettingsDialogThemeSelectSystemOption',
    icon: <IconFollowsystemOutline16 />,
  },
]

/**
 * 主题项：标题下方浅色 / 深色 / 跟随系统三个选块。
 * 与下方语言选项连续排列。
 */
const ThemeSetting = defineVue([], () => {
  const t = useTranslate()
  const themePreference = useSettings((state) => state.themePreference)
  const label = useMemo(() => t('avatarMenuSettingsDialogThemeItemLabel'))
  return () => (
    <div class={styles.theme}>
      {label.value}
      <div role="radiogroup" aria-label={label.value} class={styles.themeOptions}>
        {themeOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={themePreference.value === option.value}
            class={clsx(
              styles.themeOption,
              themePreference.value === option.value && styles.themeOptionSelected,
            )}
            onClick={() => setThemePreference(option.value)}
          >
            {option.icon}
            {t(option.label)}
          </button>
        ))}
      </div>
    </div>
  )
})

/** `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。 */
type Status = (TranslationMessage & { error?: boolean; reason?: TranslationKey }) | null

/** 导出失败附带原因：预期的错误用对应文案作原因，其他错误用错误信息。 */
const errorStatus = (key: TranslationKey, error: unknown): Status => ({
  key,
  ...(error instanceof BackupError
    ? { reason: error.key }
    : { params: { message: error instanceof Error ? error.message : String(error) } }),
  error: true,
})

const SettingCell = defineVue<{
  label: string
  description?: string
  status: Status
  action: ReactNode
}>(['label', 'description', 'status', 'action'], (props, { attrs }) => {
  const t = useTranslate()
  return () => (
    <div class={clsx(styles.cell, styles.row, attrs.class as string | undefined)}>
      <div class={styles.text}>
        <div class={styles.label}>{props.label}</div>
        {props.status || props.description ? (
          <div class={clsx(styles.description, props.status?.error && styles.error)}>
            {props.status
              ? t(
                  props.status.key,
                  props.status.reason ? { message: t(props.status.reason) } : props.status.params,
                )
              : props.description}
          </div>
        ) : null}
      </div>
      {props.action}
    </div>
  )
})

/** 选文件后只读目录与索引出勾选列表；确认后按选中会话覆盖导入，任何错误都提示导入失败。 */
const useHistoryImport = () => {
  const [file, setFile] = useState<ImportSource | null>(null)
  const [inspection, setInspection] = useState<ArchiveInspection | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [inspecting, setInspecting] = useState(false)
  const [progress, setProgress] = useState<{ processed: number; total?: number } | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const importing = useRef(false)

  const reset = () => {
    setInspection(null)
    setSelected(new Set())
  }

  /** 只解压 manifest 与索引列出会话，默认全选；失败时清掉文件并提示原因。 */
  const select = async (next: ImportSource) => {
    if (inspecting.value || importing.current) {
      return
    }
    setStatus(null)
    reset()
    setFile(next)
    setInspecting(true)
    try {
      const archive = await inspectHistory(next)
      setInspection(archive)
      setSelected(new Set(archive.sessions.map((session) => session.id)))
    } catch (error) {
      setFile(null)
      setStatus(errorStatus('historyImportFailed', error))
    } finally {
      setInspecting(false)
    }
  }

  const toggle = (id: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) {
        next.add(id)
      } else {
        next.delete(id)
      }
      return next
    })
  }

  /** 全选只作用于当前可见（可能已过滤）的会话。 */
  const toggleAll = (ids: string[], checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      for (const id of ids) {
        if (checked) {
          next.add(id)
        } else {
          next.delete(id)
        }
      }
      return next
    })
  }

  const cancel = () => {
    reset()
    setFile(null)
  }

  const confirm = async () => {
    if (!file.value || importing.current || selected.value.size === 0) {
      return
    }
    importing.current = true
    const source = file.value
    const sessionIds = selected.value
    reset()
    setProgress({ processed: 0 })
    setStatus(null)
    try {
      const count = await importHistory(source, {
        sessionIds,
        onProgress: (processed, total) => setProgress({ processed, total }),
      })
      setFile(null)
      setStatus({ key: count === 1 ? 'historyImportedOne' : 'historyImported', params: { count } })
    } catch (error) {
      setFile(null)
      setStatus(errorStatus('historyImportFailed', error))
    } finally {
      importing.current = false
      setProgress(null)
    }
  }

  const busy = useMemo(() => progress.value !== null || inspecting.value)

  return {
    file,
    inspection,
    selected,
    inspecting,
    busy,
    progress,
    status,
    select: (next: ImportSource) => void select(next),
    cancel,
    toggle,
    toggleAll,
    dismiss: () => {
      reset()
      setFile(null)
      setStatus(null)
    },
    confirm,
  }
}

/** 导入 = 覆盖：用选中文件替换本地全部会话与附件。 */
const ImportHistory = defineVue<{
  historyImport: ReturnType<typeof useHistoryImport>
  disabled: boolean
}>(['historyImport', 'disabled'], (props) => {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const { progress } = props.historyImport

  /** 目录选择：webkitRelativePath 的首段是选中的根目录，剥掉后与归档内路径对齐。 */
  const readDirectory = (files: FileList | null): ImportSource | null => {
    const map = new Map<string, File>()
    let root = ''
    for (const file of Array.from(files ?? [])) {
      const relative =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
      const segments = relative.split('/')
      if (segments.length > 1) {
        root ||= segments[0] ?? ''
        map.set(segments.slice(1).join('/'), file)
      } else {
        map.set(relative, file)
      }
    }
    return map.size > 0 ? directorySource(root || 'archive', map) : null
  }

  return () => {
    const historyImport = props.historyImport
    const activeProgress = progress.value
    return (
      <SettingCell
        class={activeProgress ? styles.importing : undefined}
        label={t('historyImport')}
        description={t('historyImportDescription')}
        status={historyImport.status.value}
        action={
          <>
            <div class={styles.importActions}>
              <Button
                variant="outlined"
                size="m"
                class={clsx(styles.cellButton, styles.uploadButton)}
                aria-busy={historyImport.busy.value}
                aria-label={historyImport.busy.value ? t('historyImport') : undefined}
                disabled={props.disabled}
                onClick={() => inputRef.current?.click()}
              >
                {historyImport.busy.value ? (
                  <IconLoadingOutline16 />
                ) : (
                  <>
                    <IconUploadOutline14 />
                    {t('upload')}
                  </>
                )}
              </Button>
              <Button
                variant="outlined"
                size="m"
                class={styles.cellButton}
                disabled={props.disabled}
                title={t('historyImportFolderHint')}
                onClick={() => folderRef.current?.click()}
              >
                {t('historyImportFolder')}
              </Button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              hidden
              onChange={(event) => {
                const target = event.target as HTMLInputElement
                const file = target.files?.[0]
                target.value = ''
                if (file) {
                  historyImport.select(zipSource(file))
                }
              }}
            />
            <input
              ref={folderRef}
              type="file"
              multiple
              hidden
              {...({ webkitdirectory: 'true', directory: 'true' } as Record<string, string>)}
              onChange={(event) => {
                const target = event.target as HTMLInputElement
                const source = readDirectory(target.files)
                target.value = ''
                if (source) {
                  historyImport.select(source)
                }
              }}
            />
            {activeProgress?.total !== undefined && (
              <div class={styles.importProgress}>
                <div
                  class={styles.importTrack}
                  role="progressbar"
                  aria-label={t('historyImport')}
                  aria-valuemin={0}
                  aria-valuemax={activeProgress.total}
                  aria-valuenow={activeProgress.processed}
                >
                  <span
                    style={{
                      width: `${activeProgress.total ? (activeProgress.processed / activeProgress.total) * 100 : 0}%`,
                    }}
                  />
                </div>
                <span>
                  {activeProgress.processed} / {activeProgress.total}
                </span>
              </div>
            )}
          </>
        }
      />
    )
  }
})

/** 将全部会话及图片导出为 ZIP 文件并下载 */
const ExportHistory = defineVue<{ disabled: boolean }>(['disabled'], (props) => {
  const t = useTranslate()
  const empty = useChatStore((state) => state.sessions.length === 0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  const onExport = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const { name, blob } = await exportHistory()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (error) {
      setStatus(errorStatus('historyExportFailed', error))
    } finally {
      setBusy(false)
    }
  }

  return () => (
    <SettingCell
      label={t('exportAllLabel')}
      description={t('historyExportDescription')}
      status={status.value}
      action={
        <Button
          variant="outlined"
          size="m"
          class={styles.cellButton}
          disabled={props.disabled || busy.value || empty.value}
          onClick={() => void onExport()}
        >
          <IconDownloadOutline16 />
          {t('exportAllDownload')}
        </Button>
      }
    />
  )
})
