import clsx from 'clsx'
import { defineVue, useMemo } from '../../lib/vue-compat.js'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import type { Session } from '../../services/chat/types.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MessageList } from '../messages/MessageList.js'
import { MobileHeader } from './MobileHeader.js'
import styles from './SessionView.module.css'

type SessionViewProps = {
  session: Session
  streaming: boolean
  siderCollapsed: boolean
}

/** 会话页：标题栏（移动端为顶栏）+ 消息列表，输入框吸底 */
export const SessionView = defineVue<SessionViewProps>(
  ['session', 'streaming', 'siderCollapsed'],
  (props) => {
    const t = useTranslate()
    const isMobile = useIsMobile()
    const title = useMemo(
      () => props.session.title || t('untitledChat'),
      [props.session, t]
    )
    return () => (
      <div class={styles.view}>
        {isMobile.value ? (
          <MobileHeader title={title.value} />
        ) : (
          <div class={styles.header}>
            <div class={clsx(styles.title, props.siderCollapsed && styles.withCollapsedSider)}>
              {title.value}
            </div>
          </div>
        )}
        <MessageList
          session={props.session}
          streaming={props.streaming}
          footer={
            <div class={styles.inputContainer}>
              <ChatInput sessionId={props.session.id} />
              <div class={styles.caveat}>{t('contentCaveat')}</div>
            </div>
          }
        />
      </div>
    )
  }
)
