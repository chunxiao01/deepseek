import { createId } from './id'

/** 原生桥每次接收的原始字节数；base64 后约 683 KB，避免一次跨桥传输整份大文件。 */
const CHUNK_SIZE = 512 * 1024
const FINISH_TIMEOUT_MS = 120_000

type NativeDownloader = {
  begin(requestId: string, fileName: string, mimeType: string): boolean
  writeChunk(requestId: string, base64: string): boolean
  finish(requestId: string): boolean
  abort(requestId: string): void
}

type DownloadWindow = Window & {
  Capacitor?: { isNativePlatform?: () => boolean }
  DeepSeekDownloads?: NativeDownloader
  __dsDownloadCallback?: (requestId: string, ok: boolean, message: string) => void
}

type PendingDownload = {
  resolve: (location: string) => void
  reject: (error: Error) => void
  timer?: ReturnType<typeof setTimeout>
}

const pendingDownloads = new Map<string, PendingDownload>()

/** 当前是原生 App 外壳，但壳里没有注入下载桥（旧版 APK）。 */
export class NativeDownloadUnsupportedError extends Error {
  constructor() {
    super('Native download bridge is unavailable')
    this.name = 'NativeDownloadUnsupportedError'
  }
}

const ensureCallback = (view: DownloadWindow) => {
  view.__dsDownloadCallback = (requestId, ok, message) => {
    const pending = pendingDownloads.get(requestId)
    if (!pending) {
      return
    }
    pendingDownloads.delete(requestId)
    if (pending.timer !== undefined) {
      clearTimeout(pending.timer)
    }
    if (ok) {
      pending.resolve(message)
    } else {
      pending.reject(new Error(message || 'Unable to save export file'))
    }
  }
}

const readChunkAsBase64 = (chunk: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read export file'))
    reader.readAsDataURL(chunk)
  })

const saveWithNativeBridge = async (
  bridge: NativeDownloader,
  blob: Blob,
  fileName: string,
): Promise<string> => {
  const view = window as DownloadWindow
  ensureCallback(view)
  const requestId = createId()
  let settled = false
  const completion = new Promise<string>((resolve, reject) => {
    pendingDownloads.set(requestId, { resolve, reject })
  })
  const cleanup = () => {
    const pending = pendingDownloads.get(requestId)
    if (pending?.timer !== undefined) {
      clearTimeout(pending.timer)
    }
    pendingDownloads.delete(requestId)
    settled = true
  }
  try {
    if (!bridge.begin(requestId, fileName, blob.type || 'application/zip')) {
      throw new Error('Unable to start saving the export file')
    }
    for (let offset = 0; offset < blob.size; offset += CHUNK_SIZE) {
      const base64 = await readChunkAsBase64(blob.slice(offset, offset + CHUNK_SIZE))
      if (!bridge.writeChunk(requestId, base64)) {
        throw new Error('Unable to write the export file')
      }
    }
    if (!bridge.finish(requestId)) {
      throw new Error('Unable to finish saving the export file')
    }
    const pending = pendingDownloads.get(requestId)
    if (pending) {
      pending.timer = setTimeout(() => {
        pendingDownloads.delete(requestId)
        pending.reject(new Error('Saving the export file timed out'))
      }, FINISH_TIMEOUT_MS)
    }
    return await completion
  } catch (error) {
    if (!settled) {
      cleanup()
      try {
        bridge.abort(requestId)
      } catch {
        // 原生侧可能已经开始失败清理，这里只需要把页面侧的异常交给调用方。
      }
    }
    throw error
  }
}

const saveInBrowser = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // 给浏览器留出接管下载的时间，再释放对象 URL。
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export type SaveBlobResult = {
  /** 原生桥保存成功后的位置说明；浏览器下载没有此值。 */
  location?: string
}

/**
 * 把 Blob 保存到本机：原生 App 走注入的 DeepSeekDownloads 桥（分块传字节），
 * 普通浏览器/PWA 使用 a[download]。原生壳没有桥时明确报错，不再静默失败。
 */
export const saveBlob = async (blob: Blob, fileName: string): Promise<SaveBlobResult> => {
  const view = window as DownloadWindow
  if (view.DeepSeekDownloads) {
    const location = await saveWithNativeBridge(view.DeepSeekDownloads, blob, fileName)
    return { location }
  }
  if (view.Capacitor?.isNativePlatform?.() === true) {
    throw new NativeDownloadUnsupportedError()
  }
  saveInBrowser(blob, fileName)
  return {}
}
