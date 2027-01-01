import {
  AVATAR_SIZE,
  MAX_AVATAR_BYTES,
  bytesToDataUrl,
  detectAvatarMime,
  dataUrlToBytes,
  isDefaultIdentityProfile,
  normalizeNickname,
  type AvatarMime,
  type IdentityParty,
  type IdentityProfile,
  type IdentityRole,
} from '@/services/identity/profile'
import type { ArchiveEntry, ArchiveEntryInfo } from './zipReader'
import { openSourceEntry, type ImportSource } from './source'

/** 身份扩展在历史 ZIP 内的固定位置；核心会话与索引格式不因身份功能改变。 */
export const PROFILE_EXTENSION_PATH = 'chat_demo/profile.json'
export const PROFILE_EXTENSION_DIRECTORY = 'chat_demo/profile/'
export const PROFILE_EXTENSION_VERSION = 1
const MAX_PROFILE_JSON_BYTES = 16 * 1024

export type ProfileArchiveEntry = {
  name: string
  blob: Blob
}

type AvatarMeta = {
  file: string
  mime: AvatarMime
  size: number
  width: number
  height: number
}

type PartyMeta = {
  nickname: string | null
  showNickname: boolean
  showAvatar: boolean
  avatar: AvatarMeta | null
}

type ProfileMeta = {
  profile_version: typeof PROFILE_EXTENSION_VERSION
  user: PartyMeta
  ai: PartyMeta
}

const AVATAR_EXTENSIONS: Record<AvatarMime, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const avatarFileName = (role: IdentityRole, mime: AvatarMime) =>
  `${role}-avatar.${AVATAR_EXTENSIONS[mime]}`

const parseAvatarMeta = (role: IdentityRole, value: unknown): AvatarMeta | null | undefined => {
  if (value === null) return null
  if (!isRecord(value)) return undefined
  const { file, mime, size, width, height } = value
  if (mime !== 'image/webp' && mime !== 'image/png' && mime !== 'image/jpeg') return undefined
  if (file !== avatarFileName(role, mime)) return undefined
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > MAX_AVATAR_BYTES) {
    return undefined
  }
  if (width !== AVATAR_SIZE || height !== AVATAR_SIZE) return undefined
  return { file, mime, size, width, height }
}

const parsePartyMeta = (role: IdentityRole, value: unknown): PartyMeta | null => {
  if (!isRecord(value)) return null
  const { nickname, showNickname, showAvatar } = value
  if (nickname !== null) {
    if (typeof nickname !== 'string' || /[\r\n\t]/.test(nickname)) return null
    if (normalizeNickname(nickname) !== nickname) return null
  }
  if (typeof showNickname !== 'boolean' || typeof showAvatar !== 'boolean') return null
  const avatar = parseAvatarMeta(role, value.avatar)
  if (avatar === undefined) return null
  return { nickname, showNickname, showAvatar, avatar }
}

/** 严格解析扩展清单；仅校验元数据，头像二进制随后与声明的大小/MIME 对账。 */
export const parseProfileExtension = (value: unknown): ProfileMeta | null => {
  if (!isRecord(value)) return null
  if (value.profile_version !== PROFILE_EXTENSION_VERSION) return null
  const user = parsePartyMeta('user', value.user)
  const ai = parsePartyMeta('ai', value.ai)
  if (!user || !ai) return null
  return { profile_version: PROFILE_EXTENSION_VERSION, user, ai }
}

/** 生成可选的 profile.json 与头像条目；默认身份不生成任何条目，异常头像只跳过自身。 */
export const createProfileExtension = (profile: IdentityProfile): ProfileArchiveEntry[] => {
  if (isDefaultIdentityProfile(profile)) return []
  const avatarEntries: ProfileArchiveEntry[] = []

  const toPartyMeta = (role: IdentityRole, party: IdentityParty): PartyMeta => {
    let avatar: AvatarMeta | null = null
    if (party.avatar) {
      const decoded = dataUrlToBytes(party.avatar.dataUrl)
      if (decoded && decoded.mime === party.avatar.mime) {
        const file = avatarFileName(role, decoded.mime)
        avatar = {
          file,
          mime: decoded.mime,
          size: decoded.bytes.length,
          width: AVATAR_SIZE,
          height: AVATAR_SIZE,
        }
        avatarEntries.push({
          name: `${PROFILE_EXTENSION_DIRECTORY}${file}`,
          blob: new Blob([decoded.bytes as Uint8Array<ArrayBuffer>], { type: decoded.mime }),
        })
      }
    }
    return {
      nickname: normalizeNickname(party.nickname ?? ''),
      showNickname: party.showNickname,
      showAvatar: party.showAvatar,
      avatar,
    }
  }

  const meta: ProfileMeta = {
    profile_version: PROFILE_EXTENSION_VERSION,
    user: toPartyMeta('user', profile.user),
    ai: toPartyMeta('ai', profile.ai),
  }
  return [
    {
      name: PROFILE_EXTENSION_PATH,
      blob: new Blob([JSON.stringify(meta)], { type: 'application/json' }),
    },
    ...avatarEntries,
  ]
}

const readBoundedEntry = async (entry: ArchiveEntry, maxBytes: number): Promise<Uint8Array | null> => {
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let total = 0
  for await (const chunk of entry.stream) {
    total += chunk.length
    if (total > maxBytes) return null
    chunks.push(chunk as Uint8Array<ArrayBuffer>)
  }
  if (total === 0) return null
  return new Uint8Array(await new Blob(chunks).arrayBuffer())
}

const readParty = async (
  source: ImportSource,
  entries: readonly ArchiveEntryInfo[],
  role: IdentityRole,
  meta: PartyMeta
): Promise<IdentityParty | null> => {
  if (!meta.avatar) {
    return {
      nickname: meta.nickname,
      avatar: null,
      showNickname: meta.showNickname,
      showAvatar: meta.showAvatar,
    }
  }
  const avatarMeta = meta.avatar
  const path = `${PROFILE_EXTENSION_DIRECTORY}${avatarMeta.file}`
  const info = entries.find(entry => !entry.directory && entry.path === path)
  if (!info || info.size !== avatarMeta.size) return null
  const entry = await openSourceEntry(source, path)
  if (!entry) return null
  const bytes = await readBoundedEntry(entry, MAX_AVATAR_BYTES)
  if (!bytes || bytes.length !== avatarMeta.size) return null
  if (detectAvatarMime(bytes) !== avatarMeta.mime) return null
  return {
    nickname: meta.nickname,
    avatar: { mime: avatarMeta.mime, dataUrl: bytesToDataUrl(bytes, avatarMeta.mime) },
    showNickname: meta.showNickname,
    showAvatar: meta.showAvatar,
  }
}

/**
 * 读取可选的归档身份。扩展不存在不算错误；损坏/不一致的扩展整体忽略，
 * 由调用方标记警告，绝不影响会话历史的导入。
 */
export const readProfileExtension = async (
  source: ImportSource,
  entries: readonly ArchiveEntryInfo[]
): Promise<{ profile: IdentityProfile | null; invalid: boolean }> => {
  const jsonInfo = entries.find(entry => !entry.directory && entry.path === PROFILE_EXTENSION_PATH)
  if (!jsonInfo) return { profile: null, invalid: false }
  try {
    if (jsonInfo.size <= 0 || jsonInfo.size > MAX_PROFILE_JSON_BYTES) {
      return { profile: null, invalid: true }
    }
    const jsonEntry = await openSourceEntry(source, PROFILE_EXTENSION_PATH)
    if (!jsonEntry) return { profile: null, invalid: true }
    const bytes = await readBoundedEntry(jsonEntry, MAX_PROFILE_JSON_BYTES)
    if (!bytes) return { profile: null, invalid: true }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    const meta = parseProfileExtension(JSON.parse(text) as unknown)
    if (!meta) return { profile: null, invalid: true }
    const user = await readParty(source, entries, 'user', meta.user)
    const ai = await readParty(source, entries, 'ai', meta.ai)
    if (!user || !ai) return { profile: null, invalid: true }
    return { profile: { user, ai }, invalid: false }
  } catch {
    return { profile: null, invalid: true }
  }
}
