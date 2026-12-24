import { useTranslate } from '../../i18n/index.js'
import clsx from 'clsx'
import { defineVue, useLayoutEffect, useMemo, useRef, useState } from '../../lib/vue-compat.js'
import { useIsMobile } from '../../app/viewport.js'
import { IconEditOutline16 } from '../base/icons.js'
import { getFileViewType, isImage } from '../../services/attachments.js'
import { editMessage, retryUpload } from '../../services/chat/store.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import type { UserMessage as UserMessageType } from '../../services/chat/types.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import {
  BranchSwitcher,
  type MessageVersions,
  type SelectMessageVersion,
} from './BranchSwitcher.js'
import { MessageFile } from './MessageFile.js'
import { CopyButton } from './CopyButton.js'
import styles from './UserMessage.module.css'

export const UserMessage = defineVue<{
  sessionId: string
  message: UserMessageType
  /** 回答因补传附件失败可重试时为该回答 id */
  retryUploadId: string | null
  isFirst: boolean
  isLast: boolean
  busy: boolean
  versions: MessageVersions
  onSelectVersion: SelectMessageVersion
}>(
  [
    'sessionId',
    'message',
    'retryUploadId',
    'isFirst',
    'isLast',
    'busy',
    'versions',
    'onSelectVersion',
  ],
  (props) => {
    const t = useTranslate()
    const [editing, setEditing] = useState(false)
    const [draft, setDraft] = useState(props.message.content)
    const textareaRef = useRef<HTMLTextAreaElement>(null)
    const isMobile = useIsMobile()
    const canSend = useMemo(
      () => !props.busy && (draft.value.trim() !== '' || props.message.files.length > 0),
      [props.busy, props.message, draft]
    )

    useLayoutEffect(() => {
      const textarea = textareaRef.current
      if (editing.value && textarea) {
        textarea.style.height = 'auto'
        textarea.style.height = `${Math.min(textarea.scrollHeight, 202)}px`
      }
    }, [editing, draft])

    const sendEdit = () => {
      if (
        canSend.value &&
        ensureApiKey() &&
        editMessage(props.sessionId, props.message.id, draft.value.trim())
      ) {
        stopReadAloud()
        setEditing(false)
      }
    }

    return () => {
      const message = props.message
      const retryUploadId = props.retryUploadId
      return (
        <div class={clsx(styles.container, props.isFirst && styles.isFirst)}>
          {message.files.length > 0 ? (
            <div
              class={clsx(
                styles.files,
                message.files.some((file) => !isImage(getFileViewType(file.name))) &&
                  styles.filesWithDocuments
              )}
            >
              {message.files.map((file) => (
                <MessageFile
                  key={file.id}
                  file={file}
                  onRetry={
                    retryUploadId ? () => retryUpload(props.sessionId, retryUploadId) : null
                  }
                />
              ))}
            </div>
          ) : null}
          {editing.value ? (
            <div class={styles.editor}>
              <textarea
                ref={textareaRef}
                class={styles.textarea}
                aria-label={t('editMessage')}
                autofocus
                rows={1}
                value={draft.value}
                disabled={props.busy}
                onInput={(event: Event) =>
                  setDraft((event.target as HTMLTextAreaElement).value)
                }
                onKeydown={(event: KeyboardEvent) => {
                  if (event.isComposing) {
                    return
                  }
                  if (event.key === 'Escape') {
                    setEditing(false)
                  } else if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.ctrlKey &&
                    !isMobile.value
                  ) {
                    event.preventDefault()
                    sendEdit()
                  }
                }}
              />
              <div class={styles.editorActions}>
                <Button size="s" variant="outlined" onClick={() => setEditing(false)}>
                  {t('cancel')}
                </Button>
                <Button size="s" disabled={!canSend.value} onClick={sendEdit}>
                  {t('send')}
                </Button>
              </div>
            </div>
          ) : (
            <>
              {message.content ? <div class={styles.bubble}>{message.content}</div> : null}
              <div class={styles.bottom}>
                <div class={clsx(styles.actions, props.isLast && styles.alwaysShow)}>
                  {message.content ? <CopyButton text={message.content} /> : null}
                  <IconButton
                    icon={<IconEditOutline16 />}
                    tooltip={t('editMessage')}
                    tooltipPlacement="bottom"
                    disabled={props.busy}
                    onClick={() => {
                      setDraft(message.content)
                      setEditing(true)
                    }}
                  />
                </div>
                <BranchSwitcher
                  versions={props.versions}
                  disabled={props.busy}
                  onSelect={props.onSelectVersion}
                />
              </div>
            </>
          )}
        </div>
      )
    }
  }
)
