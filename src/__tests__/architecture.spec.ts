import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const srcRoot = fileURLToPath(new URL('../', import.meta.url))

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })

const files = walk(srcRoot)
const relativeToSrc = (file: string) => relative(srcRoot, file).replaceAll('\\', '/')
const sourceFiles = files.filter((file) => /\.(ts|vue)$/.test(file))
const componentFiles = files.filter((file) => file.endsWith('.vue'))

describe('architecture guardrails', () => {
  it('keeps every component as a default-export-only SFC', () => {
    const withNamedExports = componentFiles.filter((file) =>
      /^export\s+(?!default\b)/m.test(readFileSync(file, 'utf8')),
    )
    expect(withNamedExports.map(relativeToSrc)).toEqual([])
  })

  it('does not reintroduce TSX, React, Zustand, or the Vue compatibility layer', () => {
    expect(files.filter((file) => file.endsWith('.tsx')).map(relativeToSrc)).toEqual([])
    const forbidden = sourceFiles.filter((file) =>
      /from\s+['"](?:react|react-dom|zustand|@\/lib\/vue-compat|[^'"]*\/vue-compat)['"]/.test(
        readFileSync(file, 'utf8'),
      ),
    )
    expect(forbidden.map(relativeToSrc)).toEqual([])
  })

  it('keeps UI consumers on service domain public entry points', () => {
    const consumers = sourceFiles.filter((file) =>
      /^src\/(components|composables|stores)\//.test(relativeToSrc(file)),
    )
    const deepImports = consumers.filter((file) =>
      /from\s+['"]@\/services\/(?:api|chat|history|markdown|speech|storage)\/[A-Za-z]/.test(
        readFileSync(file, 'utf8'),
      ),
    )
    expect(deepImports.map(relativeToSrc)).toEqual([])
  })

  it('does not export module-level store action wrappers', () => {
    const oldWrappers = [
      'setLocale',
      'setLocation',
      'setThemePreference',
      'setTtsVoice',
      'setApiKey',
      'setThinking',
      'setSearch',
      'setSiderCollapsed',
      'setSafetyCheck',
      'setAutoCompact',
      'setContextLimit',
      'setCompactThreshold',
      'setCompactRetainPercent',
      'resetContextSettings',
      'showToast',
      'openMobileSider',
      'closeMobileSider',
      'openSettings',
      'closeSettings',
      'ensureApiKey',
      'toggleSearchPanel',
      'closeSearchPanel',
      'activePartner',
      'addPartner',
      'updatePartner',
      'removePartner',
      'setActivePartner',
    ]
    const pattern = new RegExp(`^export\\s+const\\s+(?:${oldWrappers.join('|')})\\b`, 'm')
    const storeFiles = sourceFiles.filter((file) => relativeToSrc(file).startsWith('src/stores/'))
    const offenders = storeFiles.filter((file) => pattern.test(readFileSync(file, 'utf8')))
    expect(offenders.map(relativeToSrc)).toEqual([])
  })
})
