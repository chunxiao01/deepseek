import clsx from 'clsx'
import { defineVue, useMemo, useState } from '../../lib/vue-compat.js'
import { useTranslate } from '../../i18n/index.js'
import { IconEditOutline16, IconEllipsisOutline16, IconTrashOutline16 } from '../base/icons.js'
import { renameSession, selectSession } from '../../services/chat/store.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { IconButton } from '../base/IconButton.js'
import { Menu } from '../base/Menu.js'
import { closeMobileSider } from './mobileSiderState.js'
import styles from './SessionItem.module.css'

type SessionItemProps = {
  session: SessionSummary
  active: boolean
  onDelete: () => void
}

export const SessionItem = defineVue<SessionItemProps>(
  ['session', 'active', 'onDelete'],
  (props) => {
    const t = useTranslate()
    const [editing, setEditing] = useState(false)
    const displayTitle = useMemo(
      () => props.session.title || t('untitledChat'),
      [props.session, t]
    )

    return () => {
      if (editing.value) {
        const finish = (title: string) => {
          setEditing(false)
          if (title.trim() && title.trim() !== displayTitle.value) {
            renameSession(props.session.id, title.trim())
          }
        }
        const defaultValueProps = { defaultValue: displayTitle.value }
        return (
          <input
            class={styles.renameInput}
            {...defaultValueProps}
            autofocus
            onFocus={(event) => (event.target as HTMLInputElement).select()}
            onBlur={(event) => finish((event.target as HTMLInputElement).value)}
            onKeydown={(event) => {
              if (event.key === 'Enter' && !event.isComposing) {
                finish((event.currentTarget as HTMLInputElement).value)
              } else if (event.key === 'Escape') {
                setEditing(false)
              }
            }}
          />
        )
      }

      return (
        <div
          class={clsx(styles.item, props.active && styles.active)}
          onClick={() => {
            selectSession(props.session.id)
            closeMobileSider()
          }}
        >
          <div class={styles.title}>{displayTitle.value}</div>
          <div class={styles.action} onClick={(event) => event.stopPropagation()}>
            <Menu
              options={[
                {
                  key: 'rename',
                  label: t('sessionItemMenuRenameOption'),
                  icon: <IconEditOutline16 />,
                  onSelect: () => setEditing(true),
                },
                {
                  key: 'delete',
                  label: t('delete'),
                  icon: <IconTrashOutline16 />,
                  danger: true,
                  onSelect: props.onDelete,
                },
              ]}
              children={({ toggle }: { open: boolean; toggle: () => void }) => (
                <IconButton
                  icon={<IconEllipsisOutline16 />}
                  aria-label={t('more')}
                  onClick={toggle}
                />
              )}
            />
          </div>
        </div>
      )
    }
  }
)
