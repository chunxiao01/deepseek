<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import { storeToRefs } from 'pinia'
import clsx from 'clsx'
import Button from '@/components/base/Button.vue'
import Modal from '@/components/base/Modal.vue'
import {
  IconDataOutline16,
  IconChatOutline16,
  IconIdentityOutline16,
  IconPartnerOutline16,
  IconSettingsOutline16,
} from '@/components/base/icons'
import { useApiKeyEditor } from '@/composables/useApiKeyEditor'
import { useHistoryDelete } from '@/composables/useHistoryDelete'
import type { HistoryImport } from '@/composables/useHistoryImport'
import { useIsMobile } from '@/composables/useViewport'
import { useTranslate, type TranslationKey } from '@/i18n'
import { useChatStore } from '@/stores/chat'
import { useSettingsDialogStore, type SettingsSection } from '@/stores/settingsDialog'
import ApiKeyConfirm from './ApiKeyConfirm.vue'
import ApiKeyField from './ApiKeyField.vue'
import ChatSettings from './ChatSettings.vue'
import DeleteAllConfirm from './DeleteAllConfirm.vue'
import ExportHistory from './ExportHistory.vue'
import ImportHistory from './ImportHistory.vue'
import ImportSelectionDialog from './ImportSelectionDialog.vue'
import LocaleSetting from './LocaleSetting.vue'
import LocationSetting from './LocationSetting.vue'
import ModelSettings from './ModelSettings.vue'
import PartnerSettings from './PartnerSettings.vue'
import SettingCell from './SettingCell.vue'
import ThemeSetting from './ThemeSetting.vue'
import IdentitySettings from './IdentitySettings.vue'
import TtsVoiceSetting from './TtsVoiceSetting.vue'
import UsageSettings from './UsageSettings.vue'
import styles from './Settings.module.css'

/**
 * 设置弹窗：分「通用设置」（主题、语言、朗读音色、位置）与「数据管理」（API Key、导入、导出、删除）。
 * 桌面端为居中弹窗、左侧导航；移动端为底部弹层、导航横排在内容上方
 */
const props = defineProps<{ historyImport: HistoryImport }>()

const t = useTranslate()
const isMobile = useIsMobile()
const historyImport = props.historyImport
const { inspection: importInspection } = historyImport
// 打开时按调用方指定的分组选中，之后在弹窗内切换
const dialogStore = useSettingsDialogStore()
const section = ref<SettingsSection>(dialogStore.section)
// 切换分组不丢失正在输入的 API Key
const apiKeyEditor = useApiKeyEditor()
const historyDelete = useHistoryDelete()
const { opened: deleteOpened, busy: deleteBusy, open: openDelete } = historyDelete
const { importingHistory: replacingHistory } = storeToRefs(useChatStore())
const historyBusy = computed(
  () => historyImport.busy.value || deleteBusy.value || replacingHistory.value,
)

const sections: { value: SettingsSection; label: TranslationKey; icon: Component }[] = [
  {
    value: 'general',
    label: 'settingDialogAsideGeneralOptionLabel',
    icon: IconSettingsOutline16,
  },
  {
    value: 'identity',
    label: 'identitySettingsTitle',
    icon: IconIdentityOutline16,
  },
  {
    value: 'chat',
    label: 'settingDialogAsideChatOptionLabel',
    icon: IconChatOutline16,
  },
  { value: 'partner', label: 'settingDialogAsidePartnerOptionLabel', icon: IconPartnerOutline16 },
  { value: 'data', label: 'settingDialogAsideDataOptionLabel', icon: IconDataOutline16 },
]

const handleClose = () => {
  if (!deleteBusy.value) {
    historyImport.dismiss()
    dialogStore.closeSettings()
  }
}
</script>

<template>
  <Modal
    :title="t('settings')"
    closable
    :class="styles.dialog"
    :main-class-name="styles.dialogMain"
    :on-close="handleClose"
  >
    <div role="tablist" :class="styles.navigation">
      <button
        v-for="item in sections"
        :key="item.value"
        type="button"
        role="tab"
        :aria-selected="section === item.value"
        :class="clsx(styles.navItem, section === item.value && styles.navItemActive)"
        @click="section = item.value"
      >
        <component :is="item.icon" />
        {{ t(item.label) }}
      </button>
    </div>
    <div role="tabpanel" :class="styles.content">
      <template v-if="section === 'general'">
        <ThemeSetting />
        <LocaleSetting />
        <TtsVoiceSetting />
        <LocationSetting />
      </template>
      <IdentitySettings v-else-if="section === 'identity'" />
      <ChatSettings v-else-if="section === 'chat'" />
      <PartnerSettings v-else-if="section === 'partner'" />
      <template v-else>
        <ApiKeyField :editor="apiKeyEditor" />
        <div :class="styles.cell">
          <ModelSettings />
        </div>
        <div :class="styles.cell">
          <UsageSettings />
        </div>
        <ImportHistory :history-import="historyImport" :disabled="historyBusy" />
        <ExportHistory :disabled="historyBusy" />
        <SettingCell :label="t('deleteAllSessions')" :status="null">
          <template #action>
            <Button
              variant="dangerOutlined"
              size="m"
              :class="styles.cellButton"
              :disabled="historyBusy"
              @click="openDelete"
            >
              {{ t('delete') }}
            </Button>
          </template>
        </SettingCell>
        <ApiKeyConfirm v-if="isMobile" :editor="apiKeyEditor" />
      </template>
    </div>
  </Modal>
  <ImportSelectionDialog v-if="importInspection" :history-import="historyImport" />
  <DeleteAllConfirm v-if="deleteOpened" :history-delete="historyDelete" />
</template>
