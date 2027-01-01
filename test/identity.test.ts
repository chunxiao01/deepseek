import './setup.js'
import assert from 'node:assert/strict'
import { beforeEach, describe, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { strToU8, zipSync } from 'fflate'
import { archiveFiles, zipOf } from './fixtures.js'
import * as db from '../src/services/storage/chatDb.js'
import { exportArchive } from '../src/services/history/exportArchive.js'
import { inspectArchive } from '../src/services/history/inspectArchive.js'
import { importArchive } from '../src/services/history/importArchive.js'
import {
  PROFILE_EXTENSION_DIRECTORY,
  PROFILE_EXTENSION_PATH,
  createProfileExtension,
  readProfileExtension,
  type ProfileArchiveEntry,
} from '../src/services/history/profileArchive.js'
import {
  listSourceEntries,
  zipSource,
  type ImportSource,
} from '../src/services/history/source.js'
import { importHistory } from '../src/services/chat/backup.js'
import { pinia } from '../src/stores/pinia.js'
import { useIdentityStore } from '../src/stores/identity.js'
import {
  IDENTITY_STORAGE_KEY,
  bytesToDataUrl,
  createDefaultIdentityProfile,
  detectAvatarMime,
  isDefaultIdentityProfile,
  normalizeNickname,
  parseIdentityProfile,
  serializeIdentityProfile,
  type IdentityAvatar,
  type IdentityProfile,
} from '../src/services/identity/profile.js'

const PNG_AVATAR: IdentityAvatar = {
  mime: 'image/png',
  dataUrl: bytesToDataUrl(
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
    'image/png'
  ),
}

const WEBP_AVATAR: IdentityAvatar = {
  mime: 'image/webp',
  dataUrl: bytesToDataUrl(
    Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x04, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
    'image/webp'
  ),
}

const customProfile = (withAvatars = true): IdentityProfile => ({
  user: {
    nickname: '小深同学',
    avatar: withAvatars ? PNG_AVATAR : null,
    showNickname: true,
    showAvatar: false,
  },
  ai: {
    nickname: 'DeepSeek 助手',
    avatar: withAvatars ? WEBP_AVATAR : null,
    showNickname: false,
    showAvatar: true,
  },
})

const zipWithExtras = async (
  files: Record<string, string>,
  extras: ProfileArchiveEntry[]
): Promise<ImportSource> => {
  const entries: Record<string, Uint8Array> = {}
  for (const [path, text] of Object.entries(files)) entries[path] = strToU8(text)
  for (const extra of extras) {
    entries[extra.name] = new Uint8Array(await extra.blob.arrayBuffer())
  }
  return zipSource(
    new File([zipSync(entries) as unknown as BlobPart], 'identity-archive.zip')
  )
}

describe('identity profile pure helpers', () => {
  test('normalizes nicknames and round-trips the strict stored schema', () => {
    assert.equal(normalizeNickname('  Alice\n\tSmith  '), 'Alice Smith')
    assert.equal(normalizeNickname('   '), null)
    assert.equal(normalizeNickname('x'.repeat(40)), 'x'.repeat(24))
    // HTML maxlength counts UTF-16 code units, so 30 emojis are cut at 12 whole emojis.
    assert.equal(normalizeNickname('😀'.repeat(30)), '😀'.repeat(12))
    assert.equal(normalizeNickname(`${'a'.repeat(23)}😀`), 'a'.repeat(23))

    const profile = customProfile()
    const serialized = JSON.parse(JSON.stringify(serializeIdentityProfile(profile)))
    assert.equal(serialized.profile_version, 1)
    assert.deepEqual(parseIdentityProfile(serialized), profile)
    assert.equal(isDefaultIdentityProfile(profile), false)
    assert.equal(isDefaultIdentityProfile(createDefaultIdentityProfile()), true)
  })

  test('rejects forged avatars and invalid persisted profiles', () => {
    assert.equal(detectAvatarMime(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png')
    assert.equal(detectAvatarMime(Uint8Array.from([1, 2, 3])), null)
    assert.equal(parseIdentityProfile({ ...serializeIdentityProfile(customProfile()), profile_version: 2 }), null)
    assert.deepEqual(
      parseIdentityProfile({
        ...serializeIdentityProfile(customProfile()),
        user: { ...customProfile().user, nickname: 'x'.repeat(25) },
      }),
      null
    )
    assert.equal(
      detectAvatarMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])),
      'image/jpeg'
    )
  })
})

describe('identity store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  test('updates nicknames, avatars and display switches, and persists atomically', () => {
    const store = useIdentityStore()
    store.setNickname('user', '  小明  ')
    store.setAvatar('ai', PNG_AVATAR)
    store.setShowAvatar('user', false)
    store.setShowNickname('ai', false)

    assert.equal(store.profile.user.nickname, '小明')
    assert.equal(store.profile.user.showAvatar, false)
    assert.deepEqual(store.profile.ai.avatar, PNG_AVATAR)
    assert.equal(store.profile.ai.showNickname, false)
    const raw = JSON.parse(localStorage.getItem(IDENTITY_STORAGE_KEY)!)
    assert.equal(raw.profile_version, 1)
    assert.equal(raw.user.nickname, '小明')
    assert.deepEqual(raw.ai.avatar, PNG_AVATAR)
  })

  test('rolls back when storage fails and resets only identity fields', () => {
    const store = useIdentityStore()
    store.setNickname('user', '保留')
    store.setShowAvatar('user', false)
    store.setShowNickname('user', false)
    store.setNickname('ai', '助手')

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota exceeded')
    })
    assert.throws(() => store.setNickname('user', '不会保存'), /quota exceeded/)
    spy.mockRestore()
    assert.equal(store.profile.user.nickname, '保留')

    store.resetParty('user')
    assert.equal(store.profile.user.nickname, null)
    assert.equal(store.profile.user.avatar, null)
    assert.equal(store.profile.user.showAvatar, false)
    assert.equal(store.profile.user.showNickname, false)

    store.resetParty('ai')
    assert.equal(store.profile.ai.nickname, null)
  })

  test('restores valid profiles atomically and rejects invalid input', async () => {
    const store = useIdentityStore()
    const result = await store.restoreProfile(customProfile(false))
    assert.deepEqual(result, { avatarsDropped: false })
    assert.equal(store.profile.user.nickname, '小深同学')
    assert.equal(store.profile.ai.nickname, 'DeepSeek 助手')

    const previous = store.snapshot()
    await assert.rejects(
      () =>
        store.restoreProfile({
          user: { nickname: 'ok', avatar: null, showNickname: 'yes', showAvatar: true },
          ai: customProfile(false).ai,
        } as unknown as IdentityProfile),
      /Invalid identity profile/
    )
    assert.deepEqual(store.profile, previous)
  })

  test('falls back to default when persisted data is corrupt', async () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, '{broken')
    const { useIdentityStore: freshUse } = await import('../src/stores/identity.js')
    const store = freshUse(createPinia())
    assert.deepEqual(store.profile, createDefaultIdentityProfile())
  })
})

describe('history identity extension', () => {
  test('default identity produces no extension entries', () => {
    assert.deepEqual(createProfileExtension(createDefaultIdentityProfile()), [])
    const disabledOnly = createDefaultIdentityProfile()
    disabledOnly.user.showAvatar = false
    assert.equal(createProfileExtension(disabledOnly).length, 1)
  })

  test('creates optional metadata and avatar entries without changing core archive paths', async () => {
    const profile = customProfile()
    const entries = createProfileExtension(profile)
    assert.deepEqual(
      entries.map(entry => entry.name),
      [
        PROFILE_EXTENSION_PATH,
        `${PROFILE_EXTENSION_DIRECTORY}user-avatar.png`,
        `${PROFILE_EXTENSION_DIRECTORY}ai-avatar.webp`,
      ]
    )
    const meta = JSON.parse(await entries[0]!.blob.text())
    assert.equal(meta.profile_version, 1)
    assert.equal(meta.user.avatar.size, 12)
    assert.equal(meta.ai.avatar.mime, 'image/webp')
    assert.equal(meta.ai.avatar.width, 256)

    const source = await zipWithExtras(archiveFiles(), entries)
    const inspection = await inspectArchive(source)
    assert.deepEqual(inspection.profile, profile)
    assert.equal(inspection.profileInvalid, false)
    assert.deepEqual(inspection.sessions.map(session => session.id), ['a1', 'a2'])
    assert.equal(PROFILE_EXTENSION_DIRECTORY.startsWith('chat_demo/'), true)
  })

  test('old archives remain readable and export omits the extension for default identity', async () => {
    const oldInspection = await inspectArchive(zipOf(archiveFiles()))
    assert.equal(oldInspection.profile, null)
    assert.equal(oldInspection.profileInvalid, false)

    const defaultBlob = await exportArchive([], createDefaultIdentityProfile())
    const defaultSource = zipSource(new File([defaultBlob], 'default.zip'))
    const defaultEntries = await listSourceEntries(defaultSource)
    assert.equal(defaultEntries.some(entry => entry.path.startsWith('chat_demo/profile')), false)
    const defaultInspection = await inspectArchive(defaultSource)
    assert.equal(defaultInspection.profile, null)
    assert.equal(defaultInspection.profileInvalid, false)
  })

  test('exports and re-imports the optional identity extension through the real ZIP writer', async () => {
    const profile = customProfile()
    const blob = await exportArchive([], profile)
    const source = zipSource(new File([blob], 'custom.zip'))
    const inspection = await inspectArchive(source)
    assert.deepEqual(inspection.profile, profile)
    assert.equal(inspection.profileInvalid, false)
    const entries = await listSourceEntries(source)
    assert.ok(entries.some(entry => entry.path === PROFILE_EXTENSION_PATH))
    assert.ok(entries.some(entry => entry.path === `${PROFILE_EXTENSION_DIRECTORY}user-avatar.png`))
    const direct = await readProfileExtension(source, entries)
    assert.deepEqual(direct, { profile, invalid: false })
  })

  test('corrupt or incomplete extension never blocks session inspection or import', async () => {
    const entries = createProfileExtension(customProfile())
    const missingAvatar = entries.filter(entry => !entry.name.endsWith('ai-avatar.webp'))
    const missingSource = await zipWithExtras(archiveFiles(), missingAvatar)
    const missingInspection = await inspectArchive(missingSource)
    assert.equal(missingInspection.profile, null)
    assert.equal(missingInspection.profileInvalid, true)
    assert.equal(missingInspection.sessions.length, 2)

    const corruptSource = await zipWithExtras(archiveFiles(), [
      { name: PROFILE_EXTENSION_PATH, blob: new Blob(['{not-json'], { type: 'application/json' }) },
    ])
    const corruptInspection = await inspectArchive(corruptSource)
    assert.equal(corruptInspection.profileInvalid, true)
    await db.clearStaging()
    await importArchive(corruptSource)
    const ids = (await db.commitStaging()).map(summary => summary.id).sort()
    assert.deepEqual(ids, ['a1', 'a2'])
  })

  test('importHistory restores identity only when requested and reports invalid extensions', async () => {
    localStorage.clear()
    const store = useIdentityStore(pinia)
    store.reload()

    const source = await zipWithExtras(archiveFiles(), createProfileExtension(customProfile(false)))
    const restored = await importHistory(source, { restoreProfile: true })
    assert.equal(restored.profileStatus, 'restored')
    assert.equal(store.profile.user.nickname, '小深同学')
    assert.equal(store.profile.ai.showNickname, false)

    store.reload()
    assert.equal(store.profile.user.nickname, '小深同学')

    const skippedSource = await zipWithExtras(archiveFiles(), createProfileExtension(customProfile(false)))
    const notRestored = await importHistory(skippedSource, { restoreProfile: false })
    assert.equal(notRestored.profileStatus, 'none')

    const corruptSource = await zipWithExtras(archiveFiles(), [
      { name: PROFILE_EXTENSION_PATH, blob: new Blob(['{broken'], { type: 'application/json' }) },
    ])
    const invalid = await importHistory(corruptSource, { restoreProfile: true })
    assert.equal(invalid.profileStatus, 'invalid')
    assert.equal(store.profile.user.nickname, '小深同学')
  })
})
