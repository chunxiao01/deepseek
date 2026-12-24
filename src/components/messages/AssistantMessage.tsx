import { useTranslate } from '../../i18n/index.js'
import clsx from 'clsx'
import { defineVue } from '../../lib/vue-compat.js'
import { IconRefreshOutline16, IconWarningOutline16 } from '../base/icons.js'
import { describeReply } from '../../services/chat/describe.js'
import { canContinueReply } from '../../services/chat/reply.js'
import { continueReply, regenerateReply } from '../../services/chat/store.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import type { AssistantMessage as AssistantMessageType } from '../../services/chat/types.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { IconButton } from '../base/IconButton.js'
import { Button } from '../base/Button.js'
import { Markdown } from '../markdown/Markdown.js'
import { SiteThumbnails } from '../search/SiteLogo.js'
import { toggleSearchPanel, useSearchPanel } from '../search/searchPanelState.js'
import { ReadAloudButton } from './ReadAloudButton.js'
import { CopyButton } from './CopyButton.js'
import { ReplyArea } from './ReplyArea.js'
import { useReplyView } from './useReplyView.js'
import {
  BranchSwitcher,
  type MessageVersions,
  type SelectMessageVersion,
} from './BranchSwitcher.js'
import styles from './AssistantMessage.module.css'

const TOP_UP_URL = 'https://platform.deepseek.com/top_up'

export const AssistantMessage = defineVue<{
  sessionId: string
  message: AssistantMessageType
  isLast: boolean
  streaming: boolean
  busy: boolean
  versions: MessageVersions
  onSelectVersion: SelectMessageVersion
}>(
  ['sessionId', 'message', 'isLast', 'streaming', 'busy', 'versions', 'onSelectVersion'],
  (props) => {
    const t = useTranslate()
    const view = useReplyView(() => props.message, () => props.streaming)
    const panelEntry = useSearchPanel((state) => state.entry)

    return () => {
      const message = props.message
      const streaming = props.streaming
      const viewValue = view.value
      const notice = streaming ? null : describeReply(message)
      // 安全拒绝：已下发的思考与正文按协议丢弃，只显示模板答复。
      const refused = message.stopReason === 'refusal'
      const answer = refused ? null : viewValue.answer
      const responseText = [
        answer?.text,
        notice?.presentation === 'response' ? notice.text : null,
      ]
        .filter(Boolean)
        .join('\n\n')
      const copyText = responseText || notice?.text
      const waiting =
        streaming && viewValue.steps.length === 0 && !viewValue.answer && !message.thinking
      const summaryEntry = `${message.id}-summary`
      return (
        <div class={styles.message}>
          {refused ? null : (
            <ReplyArea
              message={message}
              view={viewValue}
              streaming={streaming}
              hasResponse={!!responseText}
            />
          )}
          {answer ? (
            <Markdown
              class="ds-assistant-message-main-content"
              content={answer.markdown}
              loading={streaming}
              cacheKey={message.id}
              disableLink={false}
              sources={viewValue.sources}
            />
          ) : null}
          {waiting ? (
            <div class={styles.waiting}>
              {[0, 1, 2].map((index) => (
                <span key={index} class={styles.waitingDot} />
              ))}
            </div>
          ) : null}
          {notice?.presentation === 'response' ? (
            <Markdown
              class="ds-assistant-message-main-content"
              content={notice.text}
              loading={false}
              cacheKey={`${message.id}-template`}
              disableLink={false}
            />
          ) : notice ? (
            <div class={styles.notice}>
              <IconWarningOutline16 />
              <span>
                {notice.text}
                {notice.action === 'apiKey' ? (
                  <>
                    {' '}
                    <button
                      type="button"
                      class={styles.noticeAction}
                      onClick={() => openSettings('data')}
                    >
                      {t('changeApiKey')}
                    </button>
                  </>
                ) : null}
                {notice.action === 'topUp' ? (
                  <>
                    {' '}
                    <a
                      class={styles.noticeAction}
                      href={TOP_UP_URL}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('topUp')}
                    </a>
                  </>
                ) : null}
              </span>
            </div>
          ) : null}
          {!streaming && !refused && viewValue.searchResults.length > 0 ? (
            <div
              class={clsx(
                styles.summary,
                panelEntry.value === summaryEntry && styles.summaryActive
              )}
              onClick={() => toggleSearchPanel(summaryEntry, viewValue.searchResults)}
            >
              <SiteThumbnails sources={viewValue.searchResults} />
              <span>
                {t(
                  viewValue.searchResults.length === 1
                    ? 'messageSearchSummary'
                    : 'messageSearchSummaries',
                  { count: viewValue.searchResults.length }
                )}
              </span>
            </div>
          ) : null}
          {streaming ? null : (
            <div class={styles.bottom}>
              <BranchSwitcher
                versions={props.versions}
                disabled={props.busy}
                onSelect={props.onSelectVersion}
              />
              <div class={clsx(styles.actions, props.isLast && styles.alwaysShow)}>
                {copyText ? <CopyButton text={copyText} /> : null}
                {responseText && !refused ? (
                  <ReadAloudButton messageId={message.id} text={responseText} />
                ) : null}
                <IconButton
                  icon={<IconRefreshOutline16 />}
                  tooltip={t('regenerate')}
                  tooltipPlacement="bottom"
                  disabled={props.busy || refused}
                  onClick={() => {
                    stopReadAloud()
                    regenerateReply(props.sessionId, message.id)
                  }}
                />
              </div>
              {props.isLast && canContinueReply(message) ? (
                <Button
                  variant="outlined"
                  size="s"
                  class={styles.continueButton}
                  disabled={props.busy}
                  onClick={() => {
                    stopReadAloud()
                    continueReply(props.sessionId, message.id)
                  }}
                >
                  {t('continueGenerating')}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      )
    }
  }
)
