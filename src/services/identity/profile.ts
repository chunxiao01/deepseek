export const IDENTITY_STORAGE_KEY = 'chat-demo:identity'
export const IDENTITY_PROFILE_VERSION = 1
export const MAX_NICKNAME_LENGTH = 24
export const AVATAR_SIZE = 256
export const MAX_AVATAR_SOURCE_BYTES = 5 * 1024 * 1024
export const MAX_AVATAR_BYTES = 200 * 1024

export const AVATAR_MIME_TYPES = ['image/webp', 'image/png', 'image/jpeg'] as const

export type AvatarMime = (typeof AVATAR_MIME_TYPES)[number]
export type IdentityRole = 'user' | 'ai'

export interface IdentityAvatar {
  mime: AvatarMime
  dataUrl: string
}

export interface IdentityParty {
  nickname: string | null
  avatar: IdentityAvatar | null
  showNickname: boolean
  showAvatar: boolean
}

export interface IdentityProfile {
  user: IdentityParty
  ai: IdentityParty
}

export interface SerializedIdentityProfile extends IdentityProfile {
  profile_version: typeof IDENTITY_PROFILE_VERSION
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const matchesBytes = (bytes: Uint8Array, offset: number, expected: readonly number[]) =>
  bytes.length >= offset + expected.length && expected.every((byte, index) => bytes[offset + index] === byte)

const asciiBytes = (value: string) => Array.from(value, char => char.charCodeAt(0))

/** Detect supported image types from their signature instead of trusting a filename or MIME header. */
export const detectAvatarMime = (bytes: Uint8Array): AvatarMime | null => {
  if (matchesBytes(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (matchesBytes(bytes, 0, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (matchesBytes(bytes, 0, asciiBytes('RIFF')) && matchesBytes(bytes, 8, asciiBytes('WEBP'))) return 'image/webp'
  return null
}

export const bytesToDataUrl = (bytes: Uint8Array, mime: AvatarMime): string => {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

export const dataUrlToBytes = (
  dataUrl: string
): { mime: AvatarMime; bytes: Uint8Array } | null => {
  const match = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!match) return null
  const mime = match[1] as AvatarMime
  const encoded = match[2]
  if (encoded.length % 4 !== 0) return null
  try {
    const binary = atob(encoded)
    if (binary.length === 0 || binary.length > MAX_AVATAR_BYTES) return null
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
    if (detectAvatarMime(bytes) !== mime) return null
    return { mime, bytes }
  } catch {
    return null
  }
}

export const parseAvatarDataUrl = (value: unknown): IdentityAvatar | null => {
  if (!isRecord(value) || typeof value.mime !== 'string' || typeof value.dataUrl !== 'string') return null
  const decoded = dataUrlToBytes(value.dataUrl)
  if (!decoded || decoded.mime !== value.mime) return null
  return { mime: decoded.mime, dataUrl: value.dataUrl }
}

export const createDefaultIdentityParty = (): IdentityParty => ({
  nickname: null,
  avatar: null,
  showNickname: true,
  showAvatar: true,
})

export const createDefaultIdentityProfile = (): IdentityProfile => ({
  user: createDefaultIdentityParty(),
  ai: createDefaultIdentityParty(),
})

export const cloneIdentityProfile = (profile: IdentityProfile): IdentityProfile => ({
  user: { ...profile.user, avatar: profile.user.avatar ? { ...profile.user.avatar } : null },
  ai: { ...profile.ai, avatar: profile.ai.avatar ? { ...profile.ai.avatar } : null },
})

/** Convert user input into a safe single-line nickname. An empty result resets to the default name. */
export const normalizeNickname = (value: string): string | null => {
  let normalized = value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NICKNAME_LENGTH)
  // Do not leave a lone UTF-16 high surrogate when the limit falls inside an emoji.
  if (/[\uD800-\uDBFF]$/.test(normalized)) normalized = normalized.slice(0, -1)
  normalized = normalized.trim()
  return normalized.length > 0 ? normalized : null
}

const parseNickname = (value: unknown): { ok: true; value: string | null } | { ok: false } => {
  if (value === null) return { ok: true, value: null }
  if (typeof value !== 'string' || /[\r\n]/.test(value)) return { ok: false }
  const trimmed = value.trim()
  if (trimmed.length > MAX_NICKNAME_LENGTH) return { ok: false }
  return { ok: true, value: trimmed.length > 0 ? trimmed : null }
}

const parseParty = (value: unknown): IdentityParty | null => {
  if (!isRecord(value)) return null
  if (typeof value.showNickname !== 'boolean' || typeof value.showAvatar !== 'boolean') return null
  const nickname = parseNickname(value.nickname)
  if (!nickname.ok) return null
  const avatar = value.avatar === null ? null : parseAvatarDataUrl(value.avatar)
  if (value.avatar !== null && avatar === null) return null
  return {
    nickname: nickname.value,
    avatar,
    showNickname: value.showNickname,
    showAvatar: value.showAvatar,
  }
}

/** Strict parser shared by localStorage and archive extensions. Returns null for any malformed profile. */
export const parseIdentityProfile = (value: unknown): IdentityProfile | null => {
  if (!isRecord(value) || value.profile_version !== IDENTITY_PROFILE_VERSION) return null
  const user = parseParty(value.user)
  const ai = parseParty(value.ai)
  if (!user || !ai) return null
  return { user, ai }
}

export const serializeIdentityProfile = (profile: IdentityProfile): SerializedIdentityProfile => ({
  profile_version: IDENTITY_PROFILE_VERSION,
  user: { ...profile.user, avatar: profile.user.avatar ? { ...profile.user.avatar } : null },
  ai: { ...profile.ai, avatar: profile.ai.avatar ? { ...profile.ai.avatar } : null },
})

export const isDefaultIdentityProfile = (profile: IdentityProfile): boolean => {
  const defaults = createDefaultIdentityProfile()
  return (['user', 'ai'] as const).every(role => {
    const party = profile[role]
    const fallback = defaults[role]
    return (
      party.nickname === fallback.nickname &&
      party.avatar === null &&
      party.showNickname === fallback.showNickname &&
      party.showAvatar === fallback.showAvatar
    )
  })
}
