<script setup lang="ts">
import clsx from 'clsx'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import Button from '@/components/base/Button.vue'
import { usePartnersStore } from '@/stores/partners'
import { DEFAULT_SYSTEM_PROMPT } from '@/services/chat'
import styles from './Settings.module.css'

/** 搭档设置：可选多个角色，每个角色带名称、系统提示词、历史后指令与开场白。 */
const t = useTranslate()
const partnersStore = usePartnersStore()
const { partners, activeId } = storeToRefs(partnersStore)

const onNameInput = (id: string, event: Event) => {
  partnersStore.updatePartner(id, { name: (event.target as HTMLInputElement).value })
}

const onSystemPromptInput = (id: string, event: Event) => {
  partnersStore.updatePartner(id, { systemPrompt: (event.target as HTMLTextAreaElement).value })
}

const onPhiInput = (id: string, event: Event) => {
  partnersStore.updatePartner(id, { phi: (event.target as HTMLTextAreaElement).value })
}

const onGreetingInput = (id: string, event: Event) => {
  partnersStore.updatePartner(id, { greeting: (event.target as HTMLTextAreaElement).value })
}
</script>

<template>
  <div :class="clsx(styles.cell, styles.row)">
    <div :class="styles.text">
      <div :class="styles.label">{{ t('settingDialogAsidePartnerOptionLabel') }}</div>
      <div :class="styles.description">
        {{ t('partnerDefaultPrompt', { prompt: DEFAULT_SYSTEM_PROMPT }) }}
      </div>
      <div :class="styles.description">{{ t('partnerScopeHint') }}</div>
    </div>
    <Button
      :variant="activeId === null ? 'primary' : 'outlined'"
      size="m"
      @click="partnersStore.setActivePartner(null)"
    >
      {{ activeId === null ? t('partnerActive') : t('partnerNone') }}
    </Button>
  </div>
  <div v-if="partners.length === 0" :class="styles.partnerEmpty">{{ t('partnerEmpty') }}</div>
  <div v-for="partner in partners" :key="partner.id" :class="styles.partnerCard">
    <div :class="styles.partnerHeader">
      <input
        :class="styles.partnerName"
        :value="partner.name"
        :placeholder="t('partnerNamePlaceholder')"
        :aria-label="t('partnerName')"
        @input="onNameInput(partner.id, $event)"
      />
      <Button
        :variant="activeId === partner.id ? 'primary' : 'outlined'"
        size="m"
        @click="partnersStore.setActivePartner(partner.id)"
      >
        {{ activeId === partner.id ? t('partnerActive') : t('partnerUse') }}
      </Button>
      <Button variant="dangerOutlined" size="m" @click="partnersStore.removePartner(partner.id)">
        {{ t('delete') }}
      </Button>
    </div>
    <label :class="styles.partnerField">
      <span :class="styles.partnerLabel">{{ t('partnerSystemPrompt') }}</span>
      <textarea
        :class="styles.partnerInput"
        :rows="3"
        :value="partner.systemPrompt"
        :placeholder="t('partnerSystemPromptPlaceholder')"
        @input="onSystemPromptInput(partner.id, $event)"
      />
    </label>
    <label :class="styles.partnerField">
      <span :class="styles.partnerLabel">{{ t('partnerPhi') }}</span>
      <textarea
        :class="styles.partnerInput"
        :rows="2"
        :value="partner.phi"
        :placeholder="t('partnerPhiDescription')"
        @input="onPhiInput(partner.id, $event)"
      />
    </label>
    <label :class="styles.partnerField">
      <span :class="styles.partnerLabel">{{ t('partnerGreeting') }}</span>
      <textarea
        :class="styles.partnerInput"
        :rows="2"
        :value="partner.greeting"
        :placeholder="t('partnerGreetingPlaceholder')"
        @input="onGreetingInput(partner.id, $event)"
      />
    </label>
  </div>
  <div :class="styles.contextActions">
    <Button variant="outlined" size="m" @click="partnersStore.addPartner()">{{ t('partnerAdd') }}</Button>
  </div>
</template>
