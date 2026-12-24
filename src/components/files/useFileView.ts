import { computed } from 'vue'
import { useEffect, useState } from '../../lib/vue-compat.js'
import { getFileViewType, isImage } from '../../services/attachments.js'
import { loadFile } from '../../services/chat/db.js'

const createViewUrl = (original: Blob, type: string) => {
  const blob = original.slice(0, original.size, type || 'application/octet-stream')
  if (type !== 'image/svg+xml') {
    return URL.createObjectURL(blob)
  }
  // SVG 缩略图用 data: 地址，单独打开图片时也与应用隔离。
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export type FileViewLink = {
  href: string
  target?: string
  rel?: string
  download?: string
}

/** 草稿传 File，已发送的附件传 IndexedDB 原件 ID。 */
export const useFileView = (source: File | string, name: string) => {
  const type = getFileViewType(name) ?? ''
  const [state, setState] = useState<
    { source: File | string; type: string; url: string | null } | undefined
  >(undefined)
  useEffect(() => {
    let active = true
    const original = typeof source === 'string' ? loadFile(source) : Promise.resolve(source)
    const pending = original
      .then((blob) => (active && blob ? createViewUrl(blob, type) : null))
      .catch(() => null)
    void pending.then((url) => {
      if (active) {
        setState({ source, type, url })
      }
    })
    return () => {
      active = false
      void pending.then((url) => {
        if (url?.startsWith('blob:')) {
          URL.revokeObjectURL(url)
        }
      })
    }
  }, [source, type])

  const url = computed(() => {
    const current = state.value
    if (!current || current.source !== source || current.type !== type) {
      return undefined
    }
    return current.url
  })
  const image = computed(() => isImage(type))
  const openInTab = type === 'application/pdf' || (image.value && type !== 'image/svg+xml')
  const action: Pick<FileViewLink, 'target' | 'rel' | 'download'> = openInTab
    ? { target: '_blank', rel: 'noreferrer' }
    : { download: name }
  const link = computed<FileViewLink | undefined>(() =>
    url.value ? { href: url.value, ...action } : undefined
  )
  return { url, image, link }
}
