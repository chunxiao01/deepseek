<script setup lang="ts">
import Button from '@/components/base/Button.vue'
import Modal from '@/components/base/Modal.vue'
import type { HistoryDelete } from '@/composables/useHistoryDelete'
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
