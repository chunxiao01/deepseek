<script setup lang="ts">
import { computed, ref } from 'vue'
import Button from '@/components/base/Button.vue'
import Checkbox from '@/components/base/Checkbox.vue'
import Modal from '@/components/base/Modal.vue'
import { useTranslate } from '@/i18n'
import { formatDate } from '@/utils/format'
import type { ArchiveSessionPreview } from '@/services/chat'
import type { HistoryImport } from '@/composables/useHistoryImport'
import IdentityAvatar from '@/components/messages/IdentityAvatar.vue'
import { isDefaultIdentityProfile } from '@/services/identity/profile'
import { useIdentityStore } from '@/stores/identity'
import styles from './Settings.module.css'

/** 归档体积展示：不足 1 MB 时按 KB 取整，避免出现 0 KB。 */
const formatBytes = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`

/** 导入前勾选会话；列表来自只读索引的探查结果，不解压会话正文。叠在设置弹窗上。 */
const props = defineProps<{ historyImport: HistoryImport }>()

const t = useTranslate()
const { inspection, selected, restoreProfile, cancel, confirm, toggle, toggleAll } =
  props.historyImport
const identityStore = useIdentityStore()
const query = ref('')

const profile = computed(() => inspection.value?.profile ?? null)
const currentIdentityIsDefault = computed(() => isDefaultIdentityProfile(identityStore.profile))

const keyword = computed(() => query.value.trim().toLowerCase())

const visible = computed(() => {
  const sessions = inspection.value?.sessions ?? []
  return keyword.value
    ? sessions.filter((session) => (session.title ?? '').toLowerCase().includes(keyword.value))
    : sessions
})

const total = computed(() => inspection.value?.sessions.length ?? 0)
const visibleIds = computed(() => visible.value.map((session) => session.id))
const selectedCount = computed(() => selected.value.size)
const allSelected = computed(
  () => visible.value.length > 0 && visible.value.every((session) => selected.value.has(session.id)),
)
const partiallySelected = computed(
  () => !allSelected.value && visible.value.some((session) => selected.value.has(session.id)),
)

const itemLabel = (session: ArchiveSessionPreview) => session.title || t('untitledChat')

const itemMeta = (session: ArchiveSessionPreview) => {
  const date = formatDate(session.updatedAt)
  return (
    t('historyImportItemMeta', {
      messages: session.messageCount,
      size: formatBytes(session.bytes),
    }) + (date ? ` · ${date}` : '')
  )
}

const onToggleAll = (checked: boolean) => toggleAll(visibleIds.value, checked)

const onRestoreProfileChange = (checked: boolean) => {
  restoreProfile.value = checked
}

const toggleFor = (id: string) => (checked: boolean) => toggle(id, checked)

const onRowClick = (id: string) => toggle(id, !selected.value.has(id))

const onQueryInput = (event: Event) => {
  query.value = (event.target as HTMLInputElement).value
}
</script>

<template>
  <Modal
    :title="t('historyImportSelectTitle')"
    :class="styles.importSelection"
    :main-class-name="styles.importSelectionMain"
    :on-close="cancel"
  >
    <div :class="styles.importSelectionHint">{{ t('historyImportSelectionHint') }}</div>
    <div v-if="inspection?.profileInvalid" :class="styles.importIdentityWarning" role="status">
      {{ t('historyProfileInvalid') }}
    </div>
    <section v-else-if="profile" :class="styles.importIdentity" aria-labelledby="history-profile-title">
      <div :class="styles.importIdentityHeader">
        <h3 id="history-profile-title" :class="styles.importIdentityTitle">
          {{ t('historyProfilePreviewTitle') }}
        </h3>
        <p :class="styles.importIdentityHint">{{ t('historyProfilePreviewDescription') }}</p>
      </div>
      <div :class="styles.importIdentityPreview">
        <div :class="styles.importIdentityParty">
          <IdentityAvatar
            role="user"
            :size="36"
            :avatar="profile.user.avatar"
            :label="t('identityAvatarLabel', { name: profile.user.nickname || t('identityUserDefaultName') })"
          />
          <span :class="styles.importIdentityName">
            {{ profile.user.nickname || t('identityUserDefaultName') }}
          </span>
        </div>
        <div :class="styles.importIdentityParty">
          <IdentityAvatar
            role="ai"
            :size="36"
            :avatar="profile.ai.avatar"
            :label="t('identityAvatarLabel', { name: profile.ai.nickname || t('identityAiDefaultName') })"
          />
          <span :class="styles.importIdentityName">
            {{ profile.ai.nickname || t('identityAiDefaultName') }}
          </span>
        </div>
      </div>
      <div :class="styles.importIdentityOption">
        <Checkbox
          :checked="restoreProfile"
          :on-change="onRestoreProfileChange"
          :ariaLabel="t('historyProfileRestore')"
        />
        <span :class="styles.importIdentityOptionLabel">{{ t('historyProfileRestore') }}</span>
      </div>
      <p :class="styles.importIdentityHint">
        {{
          currentIdentityIsDefault
            ? t('historyProfileDefaultNotice')
            : t('historyProfileOverwriteNotice')
        }}
      </p>
    </section>
    <div v-if="total === 0" :class="styles.importSelectionHint">{{ t('historyImportEmpty') }}</div>
    <template v-else>
      <div :class="styles.importSelectAll">
        <Checkbox
          :checked="allSelected"
          :indeterminate="partiallySelected"
          :on-change="onToggleAll"
          :ariaLabel="t('historyImportSelectAll')"
        />
        <span :class="styles.importSelectAllLabel">{{ t('historyImportSelectAll') }}</span>
        <span :class="styles.importSelectionCount">{{ selectedCount }} / {{ total }}</span>
      </div>
      <input
        type="search"
        :class="styles.importSearch"
        :value="query"
        :placeholder="t('historyImportSearchPlaceholder')"
        :aria-label="t('historyImportSearchPlaceholder')"
        @input="onQueryInput"
      />
      <div v-if="visible.length === 0" :class="styles.importSelectionHint">
        {{ t('historyImportSearchEmpty') }}
      </div>
      <ul v-else :class="styles.importList">
        <li v-for="session in visible" :key="session.id" :class="styles.importItem">
          <Checkbox
            :checked="selected.has(session.id)"
            :on-change="toggleFor(session.id)"
            :ariaLabel="itemLabel(session)"
          />
          <button type="button" :class="styles.importItemBody" @click="onRowClick(session.id)">
            <span :class="styles.importItemTitle">{{ itemLabel(session) }}</span>
            <span :class="styles.importItemMeta">{{ itemMeta(session) }}</span>
          </button>
        </li>
      </ul>
    </template>
    <template #footer>
      <Button variant="outlined" size="m" autofocus @click="cancel()">
        {{ t('cancel') }}
      </Button>
      <Button variant="dangerOutlined" size="m" :disabled="selectedCount === 0" @click="confirm()">
        {{ t('historyImportSelectedCount', { count: selectedCount }) }}
      </Button>
    </template>
  </Modal>
</template>
