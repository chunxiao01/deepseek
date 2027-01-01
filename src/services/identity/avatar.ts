import {
  AVATAR_SIZE,
  MAX_AVATAR_BYTES,
  MAX_AVATAR_SOURCE_BYTES,
  bytesToDataUrl,
  dataUrlToBytes,
  detectAvatarMime,
  type AvatarMime,
  type IdentityAvatar,
} from './profile'

export type AvatarErrorCode = 'avatarType' | 'avatarTooLarge' | 'avatarDecode' | 'avatarEncode'

export class AvatarProcessingError extends Error {
  constructor(readonly code: AvatarErrorCode) {
    super(code)
    this.name = 'AvatarProcessingError'
  }
}

const MAX_SOURCE_DIMENSION = 10_000

const loadImage = (bytes: Uint8Array, mime: AvatarMime) => {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return Promise.reject(new AvatarProcessingError('avatarDecode'))
  }
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: mime }))
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new AvatarProcessingError('avatarDecode'))
    image.src = url
  }).finally(() => URL.revokeObjectURL(url))
}

const canvasToBlob = (canvas: HTMLCanvasElement, mime: AvatarMime, quality: number) =>
  new Promise<Blob | null>(resolve => {
    try {
      canvas.toBlob(resolve, mime, quality)
    } catch {
      resolve(null)
    }
  })

const drawSquare = (ctx: CanvasRenderingContext2D, image: HTMLImageElement) => {
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  if (width <= 0 || height <= 0) throw new AvatarProcessingError('avatarDecode')
  if (width > MAX_SOURCE_DIMENSION || height > MAX_SOURCE_DIMENSION) {
    throw new AvatarProcessingError('avatarDecode')
  }
  const side = Math.min(width, height)
  const sx = Math.floor((width - side) / 2)
  const sy = Math.floor((height - side) / 2)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
}

const encodeSquare = async (image: HTMLImageElement): Promise<IdentityAvatar> => {
  if (typeof document === 'undefined') throw new AvatarProcessingError('avatarEncode')
  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_SIZE
  canvas.height = AVATAR_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AvatarProcessingError('avatarEncode')
  drawSquare(ctx, image)

  const tryEncode = async (mime: AvatarMime, quality?: number) => {
    const blob = await canvasToBlob(canvas, mime, quality ?? 1)
    if (!blob || blob.type !== mime || blob.size === 0 || blob.size > MAX_AVATAR_BYTES) return null
    const bytes = new Uint8Array(await blob.arrayBuffer())
    if (bytes.length === 0 || bytes.length > MAX_AVATAR_BYTES || detectAvatarMime(bytes) !== mime) return null
    return { mime, dataUrl: bytesToDataUrl(bytes, mime) }
  }

  for (const quality of [0.88, 0.68, 0.5]) {
    const encoded = await tryEncode('image/webp', quality)
    if (encoded) return encoded
  }
  const png = await tryEncode('image/png')
  if (png) return png

  // JPEG has no alpha channel: give transparent source images a solid backdrop before the last fallback.
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE)
  ctx.restore()
  drawSquare(ctx, image)
  for (const quality of [0.85, 0.65]) {
    const encoded = await tryEncode('image/jpeg', quality)
    if (encoded) return encoded
  }
  throw new AvatarProcessingError('avatarEncode')
}

const processAvatarBytes = async (bytes: Uint8Array, mime: AvatarMime): Promise<IdentityAvatar> => {
  let image: HTMLImageElement
  try {
    image = await loadImage(bytes, mime)
  } catch (error) {
    if (error instanceof AvatarProcessingError) throw error
    throw new AvatarProcessingError('avatarDecode')
  }
  return encodeSquare(image)
}

/** Validate, center-crop, and compress a local image before storing it as an identity avatar. */
export const processAvatarFile = async (file: File): Promise<IdentityAvatar> => {
  if (file.size > MAX_AVATAR_SOURCE_BYTES) throw new AvatarProcessingError('avatarTooLarge')
  if (file.size === 0) throw new AvatarProcessingError('avatarType')
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    throw new AvatarProcessingError('avatarDecode')
  }
  if (bytes.length > MAX_AVATAR_SOURCE_BYTES) throw new AvatarProcessingError('avatarTooLarge')
  const mime = detectAvatarMime(bytes)
  if (!mime) throw new AvatarProcessingError('avatarType')
  return processAvatarBytes(bytes, mime)
}

/** Re-decode an imported/stored avatar so a forged or corrupted data URL never reaches rendered content. */
export const normalizeIdentityAvatar = async (avatar: IdentityAvatar): Promise<IdentityAvatar | null> => {
  const decoded = dataUrlToBytes(avatar.dataUrl)
  if (!decoded || decoded.mime !== avatar.mime || decoded.bytes.length > MAX_AVATAR_BYTES) return null
  try {
    return await processAvatarBytes(decoded.bytes, decoded.mime)
  } catch {
    return null
  }
}
