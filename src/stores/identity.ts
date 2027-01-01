import { defineStore } from 'pinia'
import { ref } from 'vue'
import { normalizeIdentityAvatar } from '@/services/identity/avatar'
import {
  IDENTITY_STORAGE_KEY,
  cloneIdentityProfile,
  createDefaultIdentityParty,
  createDefaultIdentityProfile,
  normalizeNickname,
  parseIdentityProfile,
  serializeIdentityProfile,
  type IdentityAvatar,
  type IdentityParty,
  type IdentityProfile,
  type IdentityRole,
} from '@/services/identity/profile'

const readStoredProfile = (): IdentityProfile => {
  if (typeof localStorage === 'undefined') return createDefaultIdentityProfile()
  try {
    const raw = localStorage.getItem(IDENTITY_STORAGE_KEY)
    if (!raw) return createDefaultIdentityProfile()
    return parseIdentityProfile(JSON.parse(raw)) ?? createDefaultIdentityProfile()
  } catch {
    return createDefaultIdentityProfile()
  }
}

const writeStoredProfile = (profile: IdentityProfile): void => {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(serializeIdentityProfile(profile)))
}

/**
 * Application-wide user and AI identity. Each role stores its nickname, avatar and
 * independent display switches. Nothing here is sent to the model or saved in messages.
 */
export const useIdentityStore = defineStore('identity', () => {
  const profile = ref<IdentityProfile>(readStoredProfile())

  const snapshot = (): IdentityProfile => cloneIdentityProfile(profile.value)

  const commit = (next: IdentityProfile): void => {
    const previous = profile.value
    profile.value = cloneIdentityProfile(next)
    try {
      writeStoredProfile(profile.value)
    } catch (error) {
      profile.value = previous
      throw error
    }
  }

  const updateParty = (role: IdentityRole, update: (party: IdentityParty) => IdentityParty): void => {
    const next = snapshot()
    next[role] = update(next[role])
    commit(next)
  }

  const setNickname = (role: IdentityRole, value: string): void => {
    updateParty(role, party => ({ ...party, nickname: normalizeNickname(value) }))
  }

  const setAvatar = (role: IdentityRole, avatar: IdentityAvatar | null): void => {
    updateParty(role, party => ({ ...party, avatar: avatar ? { ...avatar } : null }))
  }

  const removeAvatar = (role: IdentityRole): void => {
    setAvatar(role, null)
  }

  const setShowNickname = (role: IdentityRole, visible: boolean): void => {
    updateParty(role, party => ({ ...party, showNickname: visible }))
  }

  const setShowAvatar = (role: IdentityRole, visible: boolean): void => {
    updateParty(role, party => ({ ...party, showAvatar: visible }))
  }

  /** Restore nickname and avatar only; the user's local choice to show or hide each part stays intact. */
  const resetParty = (role: IdentityRole): void => {
    updateParty(role, party => ({
      ...createDefaultIdentityParty(),
      showNickname: party.showNickname,
      showAvatar: party.showAvatar,
    }))
  }

  /**
   * Apply a profile read from a history archive as one atomic local update.
   * Avatars are decoded and re-encoded again before being trusted; an unusable avatar is dropped
   * instead of failing the whole restore, while a storage write failure rolls the profile back.
   */
  const restoreProfile = async (incoming: IdentityProfile): Promise<{ avatarsDropped: boolean }> => {
    const parsed = parseIdentityProfile(serializeIdentityProfile(incoming))
    if (!parsed) throw new Error('Invalid identity profile')
    let avatarsDropped = false
    for (const role of ['user', 'ai'] as const) {
      if (!parsed[role].avatar) continue
      const normalized = await normalizeIdentityAvatar(parsed[role].avatar!)
      if (!normalized) avatarsDropped = true
      parsed[role].avatar = normalized
    }
    commit(parsed)
    return { avatarsDropped }
  }

  const reload = (): void => {
    profile.value = readStoredProfile()
  }

  return {
    profile,
    snapshot,
    reload,
    setNickname,
    setAvatar,
    removeAvatar,
    setShowNickname,
    setShowAvatar,
    resetParty,
    restoreProfile,
  }
})
