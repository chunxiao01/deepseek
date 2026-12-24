import { defineVue, useMemo } from '../../lib/vue-compat.js'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { usePartners } from '../../services/partners.js'
import { MobileHeader } from './MobileHeader.js'
import styles from './Welcome.module.css'

/** 新对话：问候语 + 输入框。桌面端居中；移动端输入框吸底 */
export const Welcome = defineVue([], () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  // 选中搭档时用它的开场白开局；否则保持默认问候语
  const partner = usePartners((state) => state.partners.find((item) => item.id === state.activeId))
  const greeting = useMemo(
    () => partner.value?.greeting.trim() || t('welcomeMessageChat250808'),
    [partner, t]
  )
  return () => (
    <div class={styles.container}>
      {isMobile.value ? <MobileHeader /> : null}
      <div class={styles.welcome}>
        <div class={styles.greeting}>{greeting.value}</div>
        <ChatInput sessionId={null} />
        {isMobile.value ? <div class={styles.caveat}>{t('contentCaveat')}</div> : null}
      </div>
    </div>
  )
})
