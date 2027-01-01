<script setup lang="ts">
import { computed } from 'vue'
import { useTranslate } from '@/i18n'
import { useIdentityStore } from '@/stores/identity'
import type { IdentityRole } from '@/services/identity/profile'
import IdentityAvatar from './IdentityAvatar.vue'
import styles from './IdentityHeader.module.css'

const props = withDefaults(
  defineProps<{
    role: IdentityRole
    align?: 'start' | 'end'
  }>(),
  { align: 'start' }
)

const t = useTranslate()
const identityStore = useIdentityStore()
const party = computed(() => identityStore.profile[props.role])
const visible = computed(() => party.value.showAvatar || party.value.showNickname)
const name = computed(
  () => party.value.nickname ?? t(props.role === 'user' ? 'identityUserDefaultName' : 'identityAiDefaultName')
)
const avatarSize = computed(() => (props.role === 'user' ? 28 : 30))
</script>

<template>
  <div
    v-if="visible"
    :class="[styles.header, props.align === 'end' && styles.end]"
    :data-identity-role="props.role"
  >
    <IdentityAvatar
      v-if="party.showAvatar"
      :role="props.role"
      :size="avatarSize"
      :label="t('identityAvatarLabel', { name })"
    />
    <span v-if="party.showNickname" :class="styles.name" :title="name">{{ name }}</span>
  </div>
</template>
