<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import clsx from 'clsx'
import { useTranslate } from '@/i18n'
import {
  IconBranchOutline16,
  IconRefreshOutline16,
  IconThumbDownOutline16,
  IconThumbUpOutline16,
  IconWarningOutline16,
} from '@/components/base/icons'
import { describeReply } from '@/services/chat'
import { canContinueReply } from '@/services/chat'
import {
  branchConversation,
  canBranchReply,
  continueReply,
  messageUsageRecords,
  regenerateReply,
  setMessageFeedback,
} from '@/services/chat'
import { stopReadAloud } from '@/services/speech'
import type {
  AssistantMessage as AssistantMessageType,
  MessageFeedback,
} from '@/services/chat'
import type { MessageVersions } from '@/services/chat'
import { useSettingsDialogStore } from '@/stores/settingsDialog'
import { useSearchPanelStore } from '@/stores/searchPanel'
import { useToastStore } from '@/stores/toast'
import { useReplyView } from '@/composables/useReplyView'
import IconButton from '@/components/base/IconButton.vue'
import Button from '@/components/base/Button.vue'
import Markdown from '@/components/markdown/Markdown.vue'
import SiteThumbnails from '@/components/search/SiteThumbnails.vue'
import ReadAloudButton from './ReadAloudButton.vue'
import CopyButton from './CopyButton.vue'
import ShareButton from './ShareButton.vue'
import MessageUsagePopover from './MessageUsagePopover.vue'
import ReplyArea from './ReplyArea.vue'
import BranchSwitcher from './BranchSwitcher.vue'
import styles from './AssistantMessage.module.css'

const TOP_UP_URL = 'https://platform.deepseek.com/top_up'

const props = defineProps<{
  sessionId: string
  message: AssistantMessageType
  isLast: boolean
  streaming: boolean
  busy: boolean
  versions: MessageVersions
  onSelectVersion: (messageId: string, anchorTop: number) => void
}>()

const t = useTranslate()
const view = useReplyView(() => props.message, () => props.streaming)
const settingsDialogStore = useSettingsDialogStore()
const searchPanelStore = useSearchPanelStore()
const toastStore = useToastStore()
const { entry: panelEntry } = storeToRefs(searchPanelStore)

const notice = computed(() => (props.streaming ? null : describeReply(props.message)))
// 安全拒绝：已下发的思考与正文按协议丢弃，只显示模板答复。
const refused = computed(() => props.message.stopReason === 'refusal')
const answer = computed(() => (refused.value ? null : view.value.answer))
const responseNoticeText = computed(() =>
  notice.value?.presentation === 'response' ? notice.value.text : null
)
const inlineNotice = computed(() =>
  notice.value && notice.value.presentation !== 'response' ? notice.value : null
)
const responseText = computed(() =>
  [answer.value?.text, responseNoticeText.value].filter(Boolean).join('\n\n')
)
const copyText = computed(() => responseText.value || notice.value?.text)
const hasUsage = computed(() => messageUsageRecords(props.message).length > 0)
const branchAvailable = computed(() => !props.busy && canBranchReply(props.message))
const waiting = computed(
  () =>
    props.streaming &&
    view.value.steps.length === 0 &&
    !view.value.answer &&
    !props.message.thinking
)
const summaryEntry = computed(() => `${props.message.id}-summary`)
const templateCacheKey = computed(() => `${props.message.id}-template`)

const regenerate = () => {
  stopReadAloud()
  regenerateReply(props.sessionId, props.message.id)
}

const continueGeneration = () => {
  stopReadAloud()
  continueReply(props.sessionId, props.message.id)
}

const toggleFeedback = (value: MessageFeedback) => {
  setMessageFeedback(
    props.sessionId,
    props.message.id,
    props.message.feedback === value ? null : value
  )
}

const branch = () => {
  stopReadAloud()
  const id = branchConversation(props.sessionId, props.message.id)
  if (id) {
    toastStore.show({ key: 'branchCreated' })
  }
}
</script>

<template>
  <div :class="styles.message">
    <ReplyArea
      v-if="!refused"
      :message="message"
      :view="view"
      :streaming="streaming"
      :has-response="!!responseText"
    />
    <Markdown
      v-if="answer"
      class="ds-assistant-message-main-content"
      :content="answer.markdown"
      :loading="streaming"
      :cache-key="message.id"
      :disable-link="false"
      :sources="view.sources"
    />
    <div v-if="waiting" :class="styles.waiting">
      <span v-for="index in 3" :key="index" :class="styles.waitingDot" />
    </div>
    <Markdown
      v-if="responseNoticeText !== null"
      class="ds-assistant-message-main-content"
      :content="responseNoticeText"
      :loading="false"
      :cache-key="templateCacheKey"
      :disable-link="false"
    />
    <div v-else-if="inlineNotice" :class="styles.notice">
      <IconWarningOutline16 />
      <span>
        {{ inlineNotice.text
        }}<template v-if="inlineNotice.action === 'apiKey'"
          >{{ ' ' }}<button
            type="button"
            :class="styles.noticeAction"
            @click="settingsDialogStore.openSettings('data')"
          >{{ t('changeApiKey') }}</button></template
        ><template v-if="inlineNotice.action === 'topUp'"
          >{{ ' ' }}<a
            :class="styles.noticeAction"
            :href="TOP_UP_URL"
            target="_blank"
            rel="noreferrer"
          >{{ t('topUp') }}</a></template
        >
      </span>
    </div>
    <div
      v-if="!streaming && !refused && view.searchResults.length > 0"
      :class="clsx(styles.summary, panelEntry === summaryEntry && styles.summaryActive)"
      @click="searchPanelStore.toggleSearchPanel(summaryEntry, view.searchResults)"
    >
      <SiteThumbnails :sources="view.searchResults" />
      <span>
        {{
          t(
            view.searchResults.length === 1 ? 'messageSearchSummary' : 'messageSearchSummaries',
            { count: view.searchResults.length }
          )
        }}
      </span>
    </div>
    <div v-if="!streaming" :class="styles.bottom">
      <BranchSwitcher :versions="versions" :disabled="busy" :on-select="onSelectVersion" />
      <div :class="clsx(styles.actions, isLast && styles.alwaysShow)">
        <CopyButton v-if="copyText" :text="copyText ?? ''" />
        <IconButton
          :icon="IconRefreshOutline16"
          :tooltip="t('regenerate')"
          tooltip-placement="bottom"
          :disabled="busy || refused"
          @click="regenerate"
        />
        <IconButton
          v-if="responseText && !refused"
          :icon="IconThumbUpOutline16"
          :tooltip="t('like')"
          tooltip-placement="bottom"
          :class="message.feedback === 'like' && styles.actionActive"
          :aria-pressed="message.feedback === 'like'"
          :disabled="busy"
          @click="toggleFeedback('like')"
        />
        <IconButton
          v-if="responseText && !refused"
          :icon="IconThumbDownOutline16"
          :tooltip="t('dislike')"
          tooltip-placement="bottom"
          :class="message.feedback === 'dislike' && styles.actionActive"
          :aria-pressed="message.feedback === 'dislike'"
          :disabled="busy"
          @click="toggleFeedback('dislike')"
        />
        <ReadAloudButton
          v-if="responseText && !refused"
          :message-id="message.id"
          :text="responseText"
        />
        <ShareButton v-if="copyText" :text="copyText ?? ''" :tooltip="t('forward')" />
        <IconButton
          :icon="IconBranchOutline16"
          :tooltip="
            branchAvailable ? t('branchInNewChat') : t('branchInNewChatUnavailable')
          "
          tooltip-placement="bottom"
          :disabled="!branchAvailable"
          @click="branch"
        />
        <MessageUsagePopover v-if="hasUsage" :message="message" />
      </div>
      <Button
        v-if="isLast && canContinueReply(message)"
        variant="outlined"
        size="s"
        :class="styles.continueButton"
        :disabled="busy"
        @click="continueGeneration"
      >
        {{ t('continueGenerating') }}
      </Button>
    </div>
  </div>
</template>
