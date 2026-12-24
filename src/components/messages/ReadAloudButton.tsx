import { useTranslate } from '../../i18n/index.js'
import {
  describeReadAloudError,
  toggleReadAloud,
  useReadAloud,
} from '../../services/speech/readAloud.js'
import { IconPlayMediaOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { showToast } from '../base/toastState.js'
import { ReadingBars } from './ReadingBars.js'
import { defineVue } from '../../lib/vue-compat.js'

/** 朗读按钮：未朗读时点击开始，加载中或朗读中点击停止；正文原样提交，由服务端过滤 markdown */
export const ReadAloudButton = defineVue<{ messageId: string; text: string }>(
  ['messageId', 'text'],
  (props) => {
    const t = useTranslate()
    const status = useReadAloud((state) => (state.messageId === props.messageId ? state.status : 'idle'))
    return () => {
      const current = status.value
      return (
        <IconButton
          icon={current === 'idle' ? <IconPlayMediaOutline16 /> : <ReadingBars mode={current} />}
          tooltip={current === 'idle' ? t('ttsPlay') : t('ttsStop')}
          tooltipPlacement="bottom"
          onClick={() =>
            toggleReadAloud(props.messageId, props.text, (error) =>
              showToast(describeReadAloudError(error))
            )
          }
        />
      )
    }
  }
)
