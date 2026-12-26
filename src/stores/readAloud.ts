import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * 朗读：同一时间只读一条回复。
 * 状态：loading（已请求、未出声）→ playing → 结束回到 idle。
 * 请求 TTS 与音频播放编排位于 services/speech/readAloud.ts。
 */
export type ReadAloudStatus = 'idle' | 'loading' | 'playing'

export const useReadAloudStore = defineStore('readAloud', () => {
  /** 正在朗读的回复 id */
  const messageId = ref<string | null>(null)
  const status = ref<ReadAloudStatus>('idle')

  const start = (id: string) => {
    messageId.value = id
    status.value = 'loading'
  }
  const markPlaying = () => {
    status.value = 'playing'
  }
  const reset = () => {
    messageId.value = null
    status.value = 'idle'
  }

  return { messageId, status, start, markPlaying, reset }
})
