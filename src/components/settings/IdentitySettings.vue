<script setup lang="ts">
import { useTranslate } from '@/i18n'
import IdentitySettingsCard from './IdentitySettingsCard.vue'
import styles from './IdentitySettings.module.css'

const t = useTranslate()
</script>

<template>
  <div :class="styles.settings">
    <p :class="styles.intro">{{ t('identitySettingsDescription') }}</p>
    <IdentitySettingsCard
      role="user"
      title-id="identity-settings-user-title"
      :title="t('identityUserCardTitle')"
      :description="t('identityUserCardDescription')"
    />
    <IdentitySettingsCard
      role="ai"
      title-id="identity-settings-ai-title"
      :title="t('identityAiCardTitle')"
      :description="t('identityAiCardDescription')"
    />
  </div>
</template>
