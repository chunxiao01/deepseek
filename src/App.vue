<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import { useSettingsStore } from '@/stores/settings'
import { useIsMobile, useMobileViewport, usePreventPageScroll } from '@/composables/useViewport'
import {
  bindChatPersistence,
  initChat,
  retrySaveSessions,
  selectSession,
} from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import SearchPanel from '@/components/search/SearchPanel.vue'
import { useSearchPanelStore } from '@/stores/searchPanel'
import SessionView from '@/components/session/SessionView.vue'
import MobileHeader from '@/components/session/MobileHeader.vue'
import Welcome from '@/components/session/Welcome.vue'
import { useSettingsDialogStore } from '@/stores/settingsDialog'
import SettingsDialog from '@/components/settings/SettingsDialog.vue'
import Toast from '@/components/base/Toast.vue'
import { useToastStore } from '@/stores/toast'
import { onUploadNotice } from '@/services/attachments'
import Button from '@/components/base/Button.vue'
import { stopReadAloud } from '@/services/speech'
import CollapsedSider from '@/components/layout/CollapsedSider.vue'
import { useMobileSiderStore } from '@/stores/mobileSider'
import Sider from '@/components/layout/Sider.vue'
import MobileSider from '@/components/layout/MobileSider.vue'
import styles from '@/assets/styles/app.module.css'

const t = useTranslate()
const isMobile = useIsMobile()
const settingsStore = useSettingsStore()
const chatStore = useChatStore()
const searchPanelStore = useSearchPanelStore()
const settingsDialogStore = useSettingsDialogStore()
const toastStore = useToastStore()
const mobileSiderStore = useMobileSiderStore()
const { locale, siderCollapsed: siderCollapsedPreference } = storeToRefs(settingsStore)
// 移动端侧边栏以独立抽屉管理开合状态
const siderCollapsed = computed(() => siderCollapsedPreference.value && !isMobile.value)
const {
  ready,
  initError,
  importingHistory,
  sessionCache,
  sessionLoadErrors,
  sessionSaveErrors,
  activeId,
  streaming: streamingMap,
} = storeToRefs(chatStore)
const saveError = computed(() => Object.values(sessionSaveErrors.value).some(Boolean))
const session = computed(() =>
  activeId.value !== null && Object.hasOwn(sessionCache.value, activeId.value)
    ? sessionCache.value[activeId.value]
    : undefined
)
const sessionLoadError = computed(() =>
  activeId.value === null ? false : sessionLoadErrors.value[activeId.value] === true
)
const frameRef = useMobileViewport(isMobile)
const streaming = computed(() =>
  activeId.value === null ? false : Object.hasOwn(streamingMap.value, activeId.value)
)

usePreventPageScroll(isMobile)

// 文件数、存储空间达到上限时，附件上只显示「上传失败」，原因用 toast 说明
let stopUploadNotice: (() => void) | undefined
// 页面隐藏 / 离开前合并尚未绘制的增量
let stopChatPersistence: (() => void) | undefined

onMounted(() => {
  document.documentElement.lang = locale.value
  stopUploadNotice = onUploadNotice((notice) => toastStore.show(notice))
  stopChatPersistence = bindChatPersistence()
  // 搜索结果面板只属于当前会话
  searchPanelStore.closeSearchPanel()
  // 切换会话时停止朗读
  stopReadAloud()
  // 移动端选中会话、切换布局后收起抽屉
  mobileSiderStore.closeMobileSider()
  void initChat()
  // 首次打开先在设置里输入 API Key
  settingsDialogStore.ensureApiKey()
})

onBeforeUnmount(() => {
  stopUploadNotice?.()
  stopChatPersistence?.()
})

watch(locale, (value) => {
  document.documentElement.lang = value
})
// 搜索结果面板只属于当前会话
watch(activeId, () => searchPanelStore.closeSearchPanel(), { flush: 'post' })
// 切换会话时停止朗读
watch(activeId, () => stopReadAloud(), { flush: 'post' })
// 移动端选中会话、切换布局后收起抽屉
watch([activeId, isMobile], () => mobileSiderStore.closeMobileSider(), { flush: 'post' })

const loadingFailed = computed(() => (!ready.value ? initError.value : sessionLoadError.value))
const retryLoading = () => {
  if (!ready.value) {
    void initChat()
  } else if (activeId.value !== null) {
    selectSession(activeId.value)
  }
}
</script>

<template>
  <div ref="frameRef" :class="styles.frame">
    <MobileSider v-if="isMobile" />
    <Sider v-else-if="!siderCollapsed" />
    <main :class="styles.main">
      <div v-if="saveError" :class="styles.saveError" role="alert">
        <span>{{ t('sessionSaveFailed') }}</span>
        <Button
          variant="outlined"
          size="s"
          :disabled="importingHistory"
          @click="retrySaveSessions"
        >
          {{ t('retry') }}
        </Button>
      </div>
      <div :class="styles.content">
        <CollapsedSider v-if="siderCollapsed" />
        <div v-if="!ready || (activeId !== null && !session)" :class="styles.loadingView">
          <MobileHeader v-if="isMobile" />
          <div :class="styles.loadingState" role="status" aria-live="polite">
            <span>
              {{
                loadingFailed
                  ? t(!ready ? 'sessionListLoadFailed' : 'sessionLoadFailed')
                  : t('sessionLoading')
              }}
            </span>
            <Button v-if="loadingFailed" variant="outlined" size="m" @click="retryLoading">
              {{ t('retry') }}
            </Button>
          </div>
        </div>
        <SessionView
          v-else-if="session"
          :session="session"
          :streaming="streaming"
          :sider-collapsed="siderCollapsed"
        />
        <Welcome v-else />
      </div>
    </main>
    <SearchPanel />
  </div>
  <SettingsDialog />
  <Toast />
</template>
