import { useTranslate } from '../../i18n/index.js'
import { defineVue, useRef } from '../../lib/vue-compat.js'
import type { MessageVersions } from '../../services/chat/branches.js'
import { IconChevronRightOutline14 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import styles from './BranchSwitcher.module.css'

export type { MessageVersions } from '../../services/chat/branches.js'
export type SelectMessageVersion = (messageId: string, anchorTop: number) => void

export const BranchSwitcher = defineVue<{
  versions: MessageVersions
  disabled: boolean
  onSelect: SelectMessageVersion
}>(['versions', 'disabled', 'onSelect'], (props) => {
  const t = useTranslate()
  const anchorRef = useRef<HTMLDivElement>(null)
  const select = (messageId: string) => {
    if (anchorRef.current) {
      props.onSelect(messageId, anchorRef.current.getBoundingClientRect().top)
    }
  }
  return () => {
    const { ids, index } = props.versions
    if (ids.length <= 1) {
      return null
    }
    return (
      <div
        ref={anchorRef}
        class={styles.switcher}
        aria-label={t('messageVersions')}
        data-message-version={ids[index]}
      >
        <IconButton
          icon={<IconChevronRightOutline14 />}
          class={styles.previous}
          aria-label={t('previousVersion')}
          disabled={props.disabled || index <= 0}
          onClick={() => select(ids[index - 1]!)}
        />
        <span class={styles.count}>
          {index + 1} / {ids.length}
        </span>
        <IconButton
          icon={<IconChevronRightOutline14 />}
          aria-label={t('nextVersion')}
          disabled={props.disabled || index >= ids.length - 1}
          onClick={() => select(ids[index + 1]!)}
        />
      </div>
    )
  }
})
