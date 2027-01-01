/**
 * Copy for the identity settings page. These entries override the legacy
 * identity labels kept alongside older extras so the page can use the same
 * concise wording and layout conventions as the other settings sections.
 */
export const zhIdentity = {
  identityUserCardDescription: '显示在你的消息中；头像和昵称可分别隐藏。',
  identityAiCardDescription: '在所有对话中全局生效；搭档名称仅用于角色管理和开场白。',
  identityShowAvatarDescription: '在对话界面中显示头像',
  identityShowNicknameDescription: '在对话界面中显示昵称',
  identityHiddenHint: '头像和昵称都已隐藏，对话界面中不会显示这项身份。',
  identityNicknameHint: '留空为“{name}”，最多 {max} 字',
  identityReset: '恢复默认身份',
  identityResetDone: '已恢复默认身份，显示开关保持不变',
} as const

export const enIdentity = {
  identityUserCardDescription: 'Shown on your messages. Avatar and nickname can be hidden separately.',
  identityAiCardDescription:
    'Applies to every conversation. Partner names are still used for roles and greetings.',
  identityShowAvatarDescription: 'Show avatars in conversations',
  identityShowNicknameDescription: 'Show nicknames in conversations',
  identityHiddenHint:
    'Avatar and nickname are both hidden, so this identity will not appear in conversations.',
  identityNicknameHint: 'Blank uses “{name}”. Max {max} characters.',
  identityReset: 'Reset identity',
  identityResetDone: 'Default identity restored. Visibility settings were kept.',
} as const
