<script lang="ts">
import * as Vue from 'vue'
import { clearHistory } from '@/services/chat'
import { useToastStore } from '@/stores/toast'

/** 删除确认保留在设置之上；失败可重试，成功只关闭确认弹窗。 */
export const useHistoryDelete = () => {
  const toast = useToastStore()
  const opened = Vue.ref(false)
  const busy = Vue.ref(false)
  let deleting = false

  const confirm = async () => {
    if (deleting) {
      return
    }
    deleting = true
    busy.value = true
    try {
      await clearHistory()
      opened.value = false
      toast.show({ key: 'historyDeleted' })
    } catch {
      toast.show({ key: 'historyDeleteFailed', type: 'error' })
    } finally {
      deleting = false
      busy.value = false
    }
  }

  return {
    opened,
    busy,
    open: () => {
      opened.value = true
    },
    cancel: () => {
      if (!deleting) {
        opened.value = false
      }
    },
    confirm,
  }
}

export type HistoryDelete = ReturnType<typeof useHistoryDelete>
</script>

<script setup lang="ts">
import Button from '@/components/base/Button.vue'
import Modal from '@/components/base/Modal.vue'
import { useTranslate } from '@/i18n'
import styles from './Settings.module.css'

const props = defineProps<{ historyDelete: HistoryDelete }>()

const t = useTranslate()
const { busy, cancel, confirm } = props.historyDelete
</script>

<template>
  <Modal
    :title="t('deleteAllSessionsModalTitle')"
    :class="styles.deleteConfirm"
    :on-close="cancel"
  >
    {{ t('deleteAllSessionsModalDescription') }}
    <template #footer>
      <div :class="styles.deleteActions" :aria-busy="busy">
        <Button variant="outlined" autofocus :disabled="busy" @click="cancel()">
          {{ t('cancel') }}
        </Button>
        <Button variant="danger" :disabled="busy" @click="confirm()">
          {{ t(busy ? 'historyDeleting' : 'deleteAllSessions') }}
        </Button>
      </div>
    </template>
  </Modal>
</template>
