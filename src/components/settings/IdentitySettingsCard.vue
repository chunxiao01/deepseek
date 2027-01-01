<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useTranslate, type TranslationKey } from '@/i18n'
import { AvatarProcessingError, processAvatarFile, type AvatarErrorCode } from '@/services/identity/avatar'
import {
  MAX_NICKNAME_LENGTH,
  normalizeNickname,
  type IdentityRole,
} from '@/services/identity/profile'
import { useIdentityStore } from '@/stores/identity'
import Button from '@/components/base/Button.vue'
import IdentityAvatar from '@/components/messages/IdentityAvatar.vue'
import SettingCell from './SettingCell.vue'
import SwitchSetting from './SwitchSetting.vue'
import styles from './IdentitySettings.module.css'

const props = defineProps<{
  role: IdentityRole
  title: string
  description: string
  titleId: string
}>()

type Feedback = { key: TranslationKey; error?: boolean }

const AVATAR_ERROR_KEYS: Record<AvatarErrorCode, TranslationKey> = {
  avatarType: 'identityAvatarType',
  avatarTooLarge: 'identityAvatarTooLarge',
  avatarDecode: 'identityAvatarDecode',
  avatarEncode: 'identityAvatarEncode',
}

const t = useTranslate()
const identityStore = useIdentityStore()
const party = computed(() => identityStore.profile[props.role])
const defaultName = computed(() =>
  t(props.role === 'user' ? 'identityUserDefaultName' : 'identityAiDefaultName')
)
const nicknameDraft = ref(party.value.nickname ?? '')
watch(
  () => party.value.nickname,
  nickname => {
    nicknameDraft.value = nickname ?? ''
  }
)
const nicknameDirty = computed(
  () => normalizeNickname(nicknameDraft.value) !== party.value.nickname
)
const previewName = computed(() => normalizeNickname(nicknameDraft.value) ?? defaultName.value)
const identityVisible = computed(() => party.value.showAvatar || party.value.showNickname)
const hasCustomIdentity = computed(() => party.value.nickname !== null || party.value.avatar !== null)

const status = ref<Feedback | null>(null)
const processing = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const commit = (action: () => void, successKey: TranslationKey) => {
  try {
    action()
    status.value = { key: successKey }
    return true
  } catch {
    status.value = { key: 'identityStorageFailed', error: true }
    return false
  }
}

/** 昵称在失焦、回车或离开弹窗时提交，不再单独占用一个保存按钮。 */
const saveNickname = () => {
  if (!nicknameDirty.value || processing.value) return
  const normalized = normalizeNickname(nicknameDraft.value)
  nicknameDraft.value = normalized ?? ''
  const saved = commit(
    () => identityStore.setNickname(props.role, normalized ?? ''),
    'identitySaved'
  )
  if (!saved) nicknameDraft.value = party.value.nickname ?? ''
}

onBeforeUnmount(saveNickname)

const clearStatus = () => {
  status.value = null
}

const toggleAvatar = (visible: boolean) => {
  commit(() => identityStore.setShowAvatar(props.role, visible), 'identitySaved')
}

const toggleNickname = (visible: boolean) => {
  commit(() => identityStore.setShowNickname(props.role, visible), 'identitySaved')
}

const chooseAvatar = () => {
  if (!processing.value) fileInput.value?.click()
}

const onAvatarFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  processing.value = true
  status.value = { key: 'identityProcessing' }
  try {
    const avatar = await processAvatarFile(file)
    commit(() => identityStore.setAvatar(props.role, avatar), 'identityAvatarUpdated')
  } catch (error) {
    const key =
      error instanceof AvatarProcessingError
        ? AVATAR_ERROR_KEYS[error.code]
        : 'identityAvatarDecode'
    status.value = { key, error: true }
  } finally {
    processing.value = false
  }
}

const resetParty = () => {
  if (processing.value) return
  const saved = commit(() => {
    identityStore.resetParty(props.role)
    nicknameDraft.value = ''
  }, 'identityResetDone')
  if (!saved) nicknameDraft.value = party.value.nickname ?? ''
}
</script>

<template>
  <section :class="styles.party" :aria-labelledby="props.titleId">
    <header :class="styles.header">
      <IdentityAvatar
        :role="props.role"
        :size="48"
        :label="t('identityAvatarLabel', { name: previewName })"
      />
      <div :class="styles.heading">
        <h3 :id="props.titleId" :class="styles.title">{{ props.title }}</h3>
        <p :class="styles.description">{{ props.description }}</p>
      </div>
      <Button
        variant="outlined"
        size="m"
        :class="styles.avatarButton"
        :disabled="processing"
        :aria-busy="processing"
        @click="chooseAvatar"
      >
        {{ processing ? t('identityProcessing') : t('identityChangeAvatar') }}
      </Button>
      <input
        ref="fileInput"
        :class="styles.fileInput"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        tabindex="-1"
        aria-hidden="true"
        @change="onAvatarFileChange"
      />
    </header>
    <p :class="styles.hint">{{ t('identityAvatarHint') }}</p>

    <div :class="styles.fields">
      <SettingCell
        :label="t('identityNicknameLabel')"
        :description="t('identityNicknameHint', { name: defaultName, max: MAX_NICKNAME_LENGTH })"
        :status="null"
      >
        <template #action>
          <input
            :id="`identity-${props.role}-nickname`"
            v-model="nicknameDraft"
            :class="styles.nicknameInput"
            type="text"
            :maxlength="MAX_NICKNAME_LENGTH"
            :placeholder="defaultName"
            :aria-label="t('identityNicknameLabel')"
            :disabled="processing"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            enterkeyhint="done"
            @input="clearStatus"
            @blur="saveNickname"
            @keydown.enter.prevent="saveNickname"
          />
        </template>
      </SettingCell>

      <SwitchSetting
        :label="t('identityShowAvatar')"
        :description="t('identityShowAvatarDescription')"
        :checked="party.showAvatar"
        :disabled="processing"
        :on-change="toggleAvatar"
      />
      <SwitchSetting
        :label="t('identityShowNickname')"
        :description="t('identityShowNicknameDescription')"
        :checked="party.showNickname"
        :disabled="processing"
        :on-change="toggleNickname"
      />
    </div>

    <p v-if="!identityVisible" :class="styles.notice">{{ t('identityHiddenHint') }}</p>

    <footer v-if="status || hasCustomIdentity" :class="styles.footer">
      <p
        v-if="status"
        :class="[styles.status, status.error && styles.statusError]"
        role="status"
        aria-live="polite"
      >
        {{ t(status.key) }}
      </p>
      <button
        v-if="hasCustomIdentity"
        type="button"
        :class="styles.resetButton"
        :disabled="processing"
        @click="resetParty"
      >
        {{ t('identityReset') }}
      </button>
    </footer>
  </section>
</template>
