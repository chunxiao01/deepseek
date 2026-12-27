<script setup lang="ts">
import clsx from 'clsx'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import DeepSeekLogo from '@/components/base/DeepSeekLogo.vue'
import {
  IconPanelLeftOutline16,
  IconSearchOutline16,
  IconSettingsOutline16,
  NewChatIcon,
} from '@/components/base/icons'
import { useSettingsStore } from '@/stores/settings'
import { groupSessions } from '@/services/chat'
import { newChat, removeSession } from '@/services/chat'
import { useChatStore } from '@/stores/chat'
import type { SessionSummary } from '@/services/chat'
import Button from '@/components/base/Button.vue'
import IconButton from '@/components/base/IconButton.vue'
import Modal from '@/components/base/Modal.vue'
import { useToastStore } from '@/stores/toast'
import { useSettingsDialogStore } from '@/stores/settingsDialog'
import { useMobileSiderStore } from '@/stores/mobileSider'
import SessionItem from './SessionItem.vue'
import SessionSearch from './SessionSearch.vue'
import styles from './Sider.module.css'

/** 展开的侧边栏：名称与收起按钮、开启新对话、按时间分组的会话列表、底部设置；移动端放在抽屉里，收起按钮关闭抽屉 */
const props = defineProps<{ mobile?: boolean }>()
const t = useTranslate()
const chatStore = useChatStore()
const settingsStore = useSettingsStore()
const toastStore = useToastStore()
const settingsDialogStore = useSettingsDialogStore()
const mobileSiderStore = useMobileSiderStore()
const { sessions, activeId } = storeToRefs(chatStore)
const now = ref<number>(Date.now())
const groups = computed(() => groupSessions(sessions.value, now.value, t))
const deleting = ref<SessionSummary | null>(null)
const deletePending = ref(false)
const searchOpen = ref(false)

let timer: ReturnType<typeof setTimeout> | undefined
const refresh = () => {
  clearTimeout(timer)
  const time = Date.now()
  now.value = time
  const midnight = new Date(time).setHours(24, 0, 0, 0)
  timer = setTimeout(refresh, midnight - time)
}
const onVisibilityChange = () => {
  if (document.visibilityState === 'visible') {
    refresh()
  }
}

onMounted(() => {
  refresh()
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('focus', refresh)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('focus', refresh)
})

const onCollapseClick = () => {
  if (props.mobile) {
    mobileSiderStore.closeMobileSider()
  } else {
    settingsStore.setSiderCollapsed(true)
  }
}

const onNewChat = () => {
  newChat()
  mobileSiderStore.closeMobileSider()
}

const requestDelete = (session: SessionSummary) => {
  deleting.value = session
}

const closeDeleteModal = () => {
  if (!deletePending.value) {
    deleting.value = null
  }
}

const cancelDelete = () => {
  deleting.value = null
}

const confirmDelete = async () => {
  const target = deleting.value
  if (!target) {
    return
  }
  deletePending.value = true
  try {
    if (await removeSession(target.id)) {
      deleting.value = null
    } else {
      toastStore.show({ key: 'sessionDeleteFailed', type: 'error' })
    }
  } finally {
    deletePending.value = false
  }
}
</script>

<template>
  <div :class="clsx(styles.sider, props.mobile && styles.mobile)">
    <div :class="styles.top">
      <div :class="styles.appName">
        <DeepSeekLogo :label="t('appName')" />
      </div>
      <div :class="styles.topActions">
        <IconButton
          size="m"
          :icon="IconSearchOutline16"
          :tooltip="t('searchSessions')"
          tooltip-placement="bottom"
          :aria-expanded="searchOpen"
          @pointerdown.stop
          @click="searchOpen = !searchOpen"
        />
        <IconButton
          size="m"
          :icon="IconPanelLeftOutline16"
          :tooltip="t('collapseSiderbarButton')"
          tooltip-placement="bottom"
          @click="onCollapseClick"
        />
      </div>
    </div>
    <SessionSearch :open="searchOpen" :on-close="() => (searchOpen = false)" />
    <button type="button" :class="styles.newChat" @click="onNewChat">
      <span :class="styles.newChatIcon"><NewChatIcon /></span>{{ t('newChat') }}
    </button>
    <div :class="styles.listWrap">
      <div :class="styles.list">
        <div v-for="group in groups" :key="group.key" :class="styles.section">
          <div :class="styles.sectionHeader">{{ group.label }}</div>
          <SessionItem
            v-for="session in group.sessions"
            :key="session.id"
            :session="session"
            :active="session.id === activeId"
            :on-delete="() => requestDelete(session)"
          />
        </div>
      </div>
    </div>
    <div :class="styles.bottom">
      <button type="button" :class="styles.settings" @click="settingsDialogStore.openSettings('general')">
        <span :class="styles.settingsIcon"><IconSettingsOutline16 /></span>
        <span :class="styles.settingsLabel">{{ t('settings') }}</span>
      </button>
    </div>
    <Modal v-if="deleting" :title="t('deleteSessionModalContentTitle')" :on-close="closeDeleteModal">
      {{ t('deleteSessionWithFilesDescription') }}
      <template #footer>
        <Button variant="outlined" :disabled="deletePending" @click="cancelDelete">
          {{ t('cancel') }}
        </Button>
        <Button variant="danger" :disabled="deletePending" @click="confirmDelete">
          {{ t('delete') }}
        </Button>
      </template>
    </Modal>
  </div>
</template>
