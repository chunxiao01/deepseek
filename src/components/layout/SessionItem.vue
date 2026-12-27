<script setup lang="ts">
import clsx from 'clsx'
import { computed, ref } from 'vue'
import { useTranslate } from '@/i18n'
import {
  IconEditOutline16,
  IconEllipsisOutline16,
  IconPinOutline16,
  IconTrashOutline16,
} from '@/components/base/icons'
import { isPinned, renameSession, selectSession, setSessionPinned } from '@/services/chat'
import type { SessionSummary } from '@/services/chat'
import IconButton from '@/components/base/IconButton.vue'
import Menu from '@/components/base/Menu.vue'
import { useMobileSiderStore } from '@/stores/mobileSider'
import styles from './SessionItem.module.css'

const props = defineProps<{
  session: SessionSummary
  active: boolean
  onDelete: () => void
}>()

const t = useTranslate()
const mobileSiderStore = useMobileSiderStore()
const editing = ref(false)
const displayTitle = computed(() => props.session.title || t('untitledChat'))

const options = computed(() => [
  {
    key: 'pin',
    label: isPinned(props.session)
      ? t('sessionItemMenuUnpinOption')
      : t('sessionItemMenuPinOption'),
    icon: IconPinOutline16,
    onSelect: () => setSessionPinned(props.session.id, !isPinned(props.session)),
  },
  {
    key: 'rename',
    label: t('sessionItemMenuRenameOption'),
    icon: IconEditOutline16,
    onSelect: () => {
      editing.value = true
    },
  },
  {
    key: 'delete',
    label: t('delete'),
    icon: IconTrashOutline16,
    danger: true,
    onSelect: () => props.onDelete(),
  },
])

const finishEditing = (title: string) => {
  editing.value = false
  if (title.trim() && title.trim() !== displayTitle.value) {
    renameSession(props.session.id, title.trim())
  }
}

const onRenameFocus = (event: FocusEvent) => {
  ;(event.target as HTMLInputElement).select()
}

const onRenameBlur = (event: FocusEvent) => {
  finishEditing((event.target as HTMLInputElement).value)
}

const onRenameKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && !event.isComposing) {
    finishEditing((event.currentTarget as HTMLInputElement).value)
  } else if (event.key === 'Escape') {
    editing.value = false
  }
}

const onSelect = () => {
  selectSession(props.session.id)
  mobileSiderStore.closeMobileSider()
}
</script>

<template>
  <input
    v-if="editing"
    :class="styles.renameInput"
    :value="displayTitle"
    autofocus
    @focus="onRenameFocus"
    @blur="onRenameBlur"
    @keydown="onRenameKeydown"
  />
  <div v-else :class="clsx(styles.item, props.active && styles.active)" @click="onSelect">
    <div :class="styles.title">{{ displayTitle }}</div>
    <div :class="styles.action" @click.stop>
      <Menu :options="options">
        <template #trigger="{ toggle }">
          <IconButton :icon="IconEllipsisOutline16" :aria-label="t('more')" @click="toggle" />
        </template>
      </Menu>
    </div>
  </div>
</template>
