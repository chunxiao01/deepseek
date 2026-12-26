import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { TranslationMessage } from '@/i18n'
import { transcribe } from '@/services/api'
import { startRecording, type Recording } from '@/services/speech'
import { useSettingsStore } from '@/stores/settings'
import { useToastStore } from '@/stores/toast'

export type VoiceInputStatus = 'idle' | 'recording' | 'transcribing'

/**
 * 录音依赖 getUserMedia，只在安全上下文可用（HTTPS、localhost、file://）。
 * 普通 HTTP 页面上直接禁用入口，避免点击后必然失败。
 */
const AVAILABLE = typeof window === 'undefined' || window.isSecureContext

const describeRecordingError = (error: unknown): TranslationMessage => {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return { key: 'voiceInputPermissionDenied' }
    }
    if (error.name === 'NotFoundError') {
      return { key: 'voiceInputNoDevice' }
    }
  }
  return { key: 'voiceInputFailed' }
}

/**
 * 语音输入（oneshot）：点击开始录音，再次点击结束并转写，结果交给 onText 填入输入框。
 * 转写中再次点击取消。录满 120 秒自动结束。
 */
export const useVoiceInput = (onText: (text: string) => void) => {
  const settingsStore = useSettingsStore()
  const toastStore = useToastStore()
  const status = ref<VoiceInputStatus>('idle')
  /** 本次录音已录秒数，只在录音中递增 */
  const seconds = ref(0)
  let recording: Recording | null = null
  let controller: AbortController | null = null
  let operation = 0
  let onTextCurrent = onText
  let stopTimer: (() => void) | undefined
  watch(
    () => onText,
    (next) => {
      onTextCurrent = next
    }
  )

  const cancelOperation = () => {
    operation++
    recording?.cancel()
    recording = null
    controller?.abort()
    controller = null
  }

  const cancel = () => {
    cancelOperation()
    status.value = 'idle'
  }

  const finish = async () => {
    const currentRecording = recording
    if (!currentRecording) {
      // 仍在等待麦克风授权时也允许取消；迟到的录音对象会立即释放。
      cancel()
      return
    }
    const currentOperation = operation
    recording = null
    let request: AbortController | null = null
    try {
      let audio: Blob | null
      try {
        audio = await currentRecording.stop()
      } finally {
        currentRecording.cancel()
      }
      if (operation !== currentOperation || !audio) {
        return
      }
      request = new AbortController()
      controller = request
      status.value = 'transcribing'
      const text = await transcribe(settingsStore.apiKey ?? '', audio, request.signal)
      if (request.signal.aborted || operation !== currentOperation) {
        return
      }
      if (text.trim()) {
        onTextCurrent(text.trim())
      } else {
        toastStore.show({ key: 'voiceInputEmpty' })
      }
    } catch {
      if (operation === currentOperation && !request?.signal.aborted) {
        toastStore.show({ key: 'voiceInputFailed' })
      }
    } finally {
      if (operation === currentOperation) {
        controller = null
        status.value = 'idle'
      }
    }
  }

  const toggle = async () => {
    if (!AVAILABLE) {
      return
    }
    if (status.value === 'recording') {
      await finish()
      return
    }
    if (status.value === 'transcribing') {
      cancel()
      return
    }
    const currentOperation = ++operation
    status.value = 'recording'
    try {
      const nextRecording = await startRecording(() => {
        if (operation === currentOperation) {
          toastStore.show({ key: 'voiceInputLimitReached' })
          void finish()
        }
      })
      if (operation !== currentOperation) {
        nextRecording.cancel()
        return
      }
      recording = nextRecording
    } catch (error) {
      if (operation === currentOperation) {
        status.value = 'idle'
        toastStore.show(describeRecordingError(error))
      }
    }
  }

  watch(
    status,
    (current) => {
      stopTimer?.()
      stopTimer = undefined
      if (current !== 'recording') {
        return
      }
      const startedAt = Date.now()
      seconds.value = 0
      // 半秒刷新一次，让显示的秒数与实际录音时长保持一致
      const timer = setInterval(() => {
        seconds.value = Math.floor((Date.now() - startedAt) / 1000)
      }, 500)
      stopTimer = () => clearInterval(timer)
    },
    { flush: 'post' }
  )

  onBeforeUnmount(() => {
    stopTimer?.()
    cancelOperation()
  })

  /** 当前录音的频谱分析节点，未录音时为 null */
  const getAnalyser = () => recording?.analyser ?? null

  return reactive({ status, seconds, getAnalyser, toggle, cancel, available: AVAILABLE })
}
