import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { TtsVoice } from '../services/api/speech.js'
import { normalizeLocation, type UserLocation } from '../services/location.js'
import { resolvePinia } from './pinia.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 本机设置，存 localStorage：API Key、语言、主题、位置、朗读音色、深度思考与智能搜索开关、侧边栏收起状态、安全审核与上下文压缩 */
type Settings = {
    apiKey: string | null
    locale: Locale
    themePreference: ThemePreference
    location: UserLocation | null
    ttsVoice: TtsVoice
    thinking: boolean
    search: boolean
    siderCollapsed: boolean
    /** 请求是否携带 safety_check.level = high */
    safetyCheck: boolean
    /** 达到阈值时是否在发送前自动压缩上下文 */
    autoCompact: boolean
    /** 上下文上限，单位 token */
    contextLimit: number
    /** 触发压缩的上下文占用阈值，单位 token */
    compactThreshold: number
    /** 压缩后原样保留的最近对话占比（百分比，按 token 折算） */
    compactRetainPercent: number
}

export const DEFAULT_CONTEXT_LIMIT = 1_000_000
export const DEFAULT_COMPACT_THRESHOLD = 900_000
export const DEFAULT_COMPACT_RETAIN_PERCENT = 16
export const MIN_CONTEXT_LIMIT = 8_000
export const MAX_CONTEXT_LIMIT = 4_000_000
export const MIN_COMPACT_RETAIN_PERCENT = 1
export const MAX_COMPACT_RETAIN_PERCENT = 50

const KEYS = {
    apiKey: 'chat-demo:api-key',
    locale: 'chat-demo:locale',
    location: 'chat-demo:location',
    themePreference: 'chat-demo:theme-preference',
    ttsVoice: 'chat-demo:tts-voice',
    thinking: 'chat-demo:thinking',
    search: 'chat-demo:search',
    siderCollapsed: 'chat-demo:sider-collapsed',
    safetyCheck: 'chat-demo:safety-check',
    autoCompact: 'chat-demo:auto-compact',
    contextLimit: 'chat-demo:context-limit',
    compactThreshold: 'chat-demo:compact-threshold',
    compactRetainPercent: 'chat-demo:compact-retain-percent',
} as const

const read = (key: string) => {
    try {
        return localStorage.getItem(key)
    } catch {
        return null
    }
}

const write = (key: string, value: string | null) => {
    try {
        if (value === null) {
            localStorage.removeItem(key)
        } else {
            localStorage.setItem(key, value)
        }
    } catch {
        // 存储不可用时只在内存中生效
    }
}

const clampNumber = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round(value)))

/** 读取整数设置；缺失或非法时回退默认值，并限制在允许范围内。 */
const readNumber = (key: string, fallback: number, min: number, max: number) => {
    const raw = read(key)
    if (raw === null) {
        return fallback
    }
    const value = Number(raw)
    return Number.isFinite(value) ? clampNumber(value, min, max) : fallback
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
    (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
    const saved = read(KEYS.locale)
    if (saved === 'zh-CN' || saved === 'en-US') {
        return saved
    }
    return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
    try {
        const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
        if (!location) {
            return null
        }
        return isChineseBrowser()
            ? location.region === 'CN' && location.province
                ? location
                : null
            : { region: location.region }
    } catch {
        return null
    }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
    const saved = read(KEYS.themePreference)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

const initialContextLimit = readNumber(
    KEYS.contextLimit,
    DEFAULT_CONTEXT_LIMIT,
    MIN_CONTEXT_LIMIT,
    MAX_CONTEXT_LIMIT
)

/** 阈值必须严格小于上限，避免压缩请求本身超出上下文。 */
const initialCompactThreshold = readNumber(
    KEYS.compactThreshold,
    DEFAULT_COMPACT_THRESHOLD,
    1,
    initialContextLimit - 1
)

const initialCompactRetainPercent = readNumber(
    KEYS.compactRetainPercent,
    DEFAULT_COMPACT_RETAIN_PERCENT,
    MIN_COMPACT_RETAIN_PERCENT,
    MAX_COMPACT_RETAIN_PERCENT
)

/**
 * 与原 Zustand `create(() => ({ ... }))` 的初始化时机保持一致：
 * 模块加载时读取一次 localStorage，Pinia store 首次创建时使用这份初始值。
 */
const initialSettings: Settings = {
    apiKey: read(KEYS.apiKey),
    locale: initialLocale(),
    location: initialLocation(),
    themePreference: initialThemePreference(),
    ttsVoice: initialTtsVoice(),
    thinking: read(KEYS.thinking) === 'true',
    search: read(KEYS.search) === 'true',
    siderCollapsed: read(KEYS.siderCollapsed) === 'true',
    // 未保存过时保持原有行为：安全审核与自动压缩都默认开启。
    safetyCheck: read(KEYS.safetyCheck) !== 'false',
    autoCompact: read(KEYS.autoCompact) !== 'false',
    contextLimit: initialContextLimit,
    compactThreshold: initialCompactThreshold,
    compactRetainPercent: initialCompactRetainPercent,
}

export const useSettingsStore = defineStore('settings', () => {
    const apiKey = ref<string | null>(initialSettings.apiKey)
    const locale = ref<Locale>(initialSettings.locale)
    const themePreference = ref<ThemePreference>(initialSettings.themePreference)
    const location = ref<UserLocation | null>(initialSettings.location)
    const ttsVoice = ref<TtsVoice>(initialSettings.ttsVoice)
    const thinking = ref(initialSettings.thinking)
    const search = ref(initialSettings.search)
    const siderCollapsed = ref(initialSettings.siderCollapsed)
    const safetyCheck = ref(initialSettings.safetyCheck)
    const autoCompact = ref(initialSettings.autoCompact)
    const contextLimit = ref(initialSettings.contextLimit)
    const compactThreshold = ref(initialSettings.compactThreshold)
    const compactRetainPercent = ref(initialSettings.compactRetainPercent)

    function setLocale(value: Locale) {
        write(KEYS.locale, value)
        locale.value = value
    }

    function setLocation(value: UserLocation | null) {
        const normalized = normalizeLocation(value)
        write(KEYS.location, normalized ? JSON.stringify(normalized) : null)
        location.value = normalized
    }

    function setThemePreference(value: ThemePreference) {
        write(KEYS.themePreference, value)
        themePreference.value = value
    }

    function setTtsVoice(value: TtsVoice) {
        write(KEYS.ttsVoice, value)
        ttsVoice.value = value
    }

    function setApiKey(value: string | null) {
        write(KEYS.apiKey, value)
        apiKey.value = value
    }

    function setThinking(value: boolean) {
        write(KEYS.thinking, String(value))
        thinking.value = value
    }

    function setSearch(value: boolean) {
        write(KEYS.search, String(value))
        search.value = value
    }

    function setSiderCollapsed(value: boolean) {
        write(KEYS.siderCollapsed, String(value))
        siderCollapsed.value = value
    }

    function setSafetyCheck(value: boolean) {
        write(KEYS.safetyCheck, String(value))
        safetyCheck.value = value
    }

    function setAutoCompact(value: boolean) {
        write(KEYS.autoCompact, String(value))
        autoCompact.value = value
    }

    /** 调整上限时同步收敛阈值，保证阈值始终小于上限。 */
    function setContextLimit(value: number) {
        const nextContextLimit = clampNumber(value, MIN_CONTEXT_LIMIT, MAX_CONTEXT_LIMIT)
        const nextThreshold = Math.min(compactThreshold.value, nextContextLimit - 1)

        write(KEYS.contextLimit, String(nextContextLimit))
        if (nextThreshold !== compactThreshold.value) {
            write(KEYS.compactThreshold, String(nextThreshold))
        }

        contextLimit.value = nextContextLimit
        compactThreshold.value = nextThreshold
    }

    function setCompactThreshold(value: number) {
        const nextThreshold = clampNumber(value, 1, contextLimit.value - 1)
        write(KEYS.compactThreshold, String(nextThreshold))
        compactThreshold.value = nextThreshold
    }

    function setCompactRetainPercent(value: number) {
        const nextPercent = clampNumber(
            Math.round(value),
            MIN_COMPACT_RETAIN_PERCENT,
            MAX_COMPACT_RETAIN_PERCENT
        )
        write(KEYS.compactRetainPercent, String(nextPercent))
        compactRetainPercent.value = nextPercent
    }

    /** 压缩时原样保留的尾部 token 预算：按上下文上限的占比折算。 */
    function compactRetainTokens(): number {
        return Math.max(1, Math.round((contextLimit.value * compactRetainPercent.value) / 100))
    }

    /** 恢复安全审核与上下文压缩的默认值。 */
    function resetContextSettings() {
        write(KEYS.safetyCheck, null)
        write(KEYS.autoCompact, null)
        write(KEYS.contextLimit, null)
        write(KEYS.compactThreshold, null)
        write(KEYS.compactRetainPercent, null)

        safetyCheck.value = true
        autoCompact.value = true
        contextLimit.value = DEFAULT_CONTEXT_LIMIT
        compactThreshold.value = DEFAULT_COMPACT_THRESHOLD
        compactRetainPercent.value = DEFAULT_COMPACT_RETAIN_PERCENT
    }

    return {
        apiKey,
        locale,
        themePreference,
        location,
        ttsVoice,
        thinking,
        search,
        siderCollapsed,
        safetyCheck,
        autoCompact,
        contextLimit,
        compactThreshold,
        compactRetainPercent,
        setLocale,
        setLocation,
        setThemePreference,
        setTtsVoice,
        setApiKey,
        setThinking,
        setSearch,
        setSiderCollapsed,
        setSafetyCheck,
        setAutoCompact,
        setContextLimit,
        setCompactThreshold,
        setCompactRetainPercent,
        compactRetainTokens,
        resetContextSettings,
    }
})

/**
 * 兼容原有模块级函数导出：
 * 调用方不需要改成 store.setXxx，仍可 `import { setLocale } from './settings.js'`。
 * 显式 useSettingsStore(resolvePinia())：组件外调用也可执行，同时兼容测试中激活的独立 Pinia。
 */
export const setLocale = (locale: Locale) => {
    useSettingsStore(resolvePinia()).setLocale(locale)
}

export const setLocation = (value: UserLocation | null) => {
    useSettingsStore(resolvePinia()).setLocation(value)
}

export const setThemePreference = (themePreference: ThemePreference) => {
    useSettingsStore(resolvePinia()).setThemePreference(themePreference)
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
    useSettingsStore(resolvePinia()).setTtsVoice(ttsVoice)
}

export const setApiKey = (apiKey: string | null) => {
    useSettingsStore(resolvePinia()).setApiKey(apiKey)
}

export const setThinking = (thinking: boolean) => {
    useSettingsStore(resolvePinia()).setThinking(thinking)
}

export const setSearch = (search: boolean) => {
    useSettingsStore(resolvePinia()).setSearch(search)
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
    useSettingsStore(resolvePinia()).setSiderCollapsed(siderCollapsed)
}

export const setSafetyCheck = (safetyCheck: boolean) => {
    useSettingsStore(resolvePinia()).setSafetyCheck(safetyCheck)
}

export const setAutoCompact = (autoCompact: boolean) => {
    useSettingsStore(resolvePinia()).setAutoCompact(autoCompact)
}

export const setContextLimit = (value: number) => {
    useSettingsStore(resolvePinia()).setContextLimit(value)
}

export const setCompactThreshold = (value: number) => {
    useSettingsStore(resolvePinia()).setCompactThreshold(value)
}

export const setCompactRetainPercent = (value: number) => {
    useSettingsStore(resolvePinia()).setCompactRetainPercent(value)
}

export const compactRetainTokens = (): number => {
    return useSettingsStore(resolvePinia()).compactRetainTokens()
}

export const resetContextSettings = () => {
    useSettingsStore(resolvePinia()).resetContextSettings()
}
