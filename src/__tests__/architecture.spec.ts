import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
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
const moduleStoreHook = /^use[A-Z]\w*Store$/
const isStoreHookCallExpression = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  moduleStoreHook.test(node.expression.text)
const typeScriptConsumers = sourceFiles.filter((file) => {
  const relativePath = relativeToSrc(file)
  return (
    file.endsWith('.ts') &&
    !relativePath.startsWith('__tests__/') &&
    !relativePath.startsWith('stores/')
  )
})

const scanTypeScriptConsumers = (
  check: (
    declaration: ts.VariableDeclaration,
    source: ts.SourceFile,
    storeVariables: Set<string>,
  ) => string | null,
) => {
  // allow-store-snapshot 仅允许用于非响应式的一次性快照，且必须写清原因；
  // 优先使用 storeToRefs，新增例外需在评审中说明为什么不能改用响应式引用。
  const snapshotMarker = /arch:allow-store-snapshot\s+(?:—|--|-)\s+\S/
  const offenders: string[] = []
  for (const file of typeScriptConsumers) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    )
    const storeVariables = new Set<string>()
    const visit = (node: ts.Node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        isStoreHookCallExpression(node.initializer)
      ) {
        storeVariables.add(node.name.text)
      }
      if (ts.isVariableDeclaration(node)) {
        const problem = check(node, source, storeVariables)
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line
        const localContext = source.text
          .split('\n')
          .slice(Math.max(0, line - 1), line + 1)
          .join('\n')
        if (problem && !snapshotMarker.test(localContext)) {
          offenders.push(`${relativeToSrc(file)}:${line + 1}: ${problem}`)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return offenders
}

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

  it('never destructures store state without storeToRefs', () => {
    const storeHook = /^use[A-Z]\w*Store$/
    const isStoreHookCall = (node: ts.Expression): node is ts.CallExpression =>
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      storeHook.test(node.expression.text)
    const offenders: string[] = []

    for (const file of componentFiles) {
      const text = readFileSync(file, 'utf8')
      const scripts = [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
      for (const match of scripts) {
        const script = match[1]
        const baseLine = text.slice(0, match.index).split('\n').length
        const source = ts.createSourceFile(
          `${file}.ts`,
          script,
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TS,
        )
        const storeVariables = new Set<string>()
        const visit = (node: ts.Node) => {
          if (
            ts.isVariableDeclaration(node) &&
            ts.isIdentifier(node.name) &&
            node.initializer &&
            isStoreHookCall(node.initializer)
          ) {
            storeVariables.add(node.name.text)
          }
          if (
            ts.isVariableDeclaration(node) &&
            ts.isObjectBindingPattern(node.name) &&
            node.initializer &&
            (isStoreHookCall(node.initializer) ||
              (ts.isIdentifier(node.initializer) && storeVariables.has(node.initializer.text)))
          ) {
            const line = baseLine + source.getLineAndCharacterOfPosition(node.getStart(source)).line
            offenders.push(`${relativeToSrc(file)}:${line}`)
          }
          ts.forEachChild(node, visit)
        }
        visit(source)
      }
    }

    expect(offenders).toEqual([])
  })

  it('does not copy reactive store properties into plain variables', () => {
    const storeHook = /^use[A-Z]\w*Store$/
    const isStoreHookCall = (node: ts.Node): node is ts.CallExpression =>
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      storeHook.test(node.expression.text)
    const offenders: string[] = []

    for (const file of componentFiles) {
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
        const baseLine = text.slice(0, match.index).split('\n').length
        const source = ts.createSourceFile(
          `${file}.ts`,
          match[1],
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TS,
        )
        const storeVariables = new Set<string>()
        const visit = (node: ts.Node) => {
          if (
            ts.isVariableDeclaration(node) &&
            ts.isIdentifier(node.name) &&
            node.initializer &&
            isStoreHookCall(node.initializer)
          ) {
            storeVariables.add(node.name.text)
          }
          if (
            ts.isVariableDeclaration(node) &&
            ts.isIdentifier(node.name) &&
            node.initializer
          ) {
            let expression: ts.Expression = node.initializer
            while (
              ts.isParenthesizedExpression(expression) ||
              ts.isAsExpression(expression) ||
              ts.isNonNullExpression(expression) ||
              ts.isSatisfiesExpression(expression)
            ) {
              expression = expression.expression
            }
            if (
              ts.isPropertyAccessExpression(expression) &&
              ts.isIdentifier(expression.expression) &&
              storeVariables.has(expression.expression.text)
            ) {
              const line = baseLine + source.getLineAndCharacterOfPosition(node.getStart(source)).line
              offenders.push(`${relativeToSrc(file)}:${line}`)
            }
          }
          ts.forEachChild(node, visit)
        }
        visit(source)
      }
    }

    expect(offenders).toEqual([])
  })

  it('applies both store-reactivity rules to .ts consumers (composables, services, utils)', () => {
    const destructuring = scanTypeScriptConsumers((node, _source, storeVariables) => {
      if (
        ts.isObjectBindingPattern(node.name) &&
        node.initializer &&
        (isStoreHookCallExpression(node.initializer) ||
          (ts.isIdentifier(node.initializer) && storeVariables.has(node.initializer.text)))
      ) {
        return 'destructures store state without storeToRefs'
      }
      return null
    })
    const aliases = scanTypeScriptConsumers((node, _source, storeVariables) => {
      if (!ts.isIdentifier(node.name) || !node.initializer) return null
      let expression: ts.Expression = node.initializer
      while (
        ts.isParenthesizedExpression(expression) ||
        ts.isAsExpression(expression) ||
        ts.isNonNullExpression(expression) ||
        ts.isSatisfiesExpression(expression)
      ) {
        expression = expression.expression
      }
      if (
        ts.isPropertyAccessExpression(expression) &&
        ts.isIdentifier(expression.expression) &&
        storeVariables.has(expression.expression.text)
      ) {
        return `aliases store.${expression.name.text} into a plain variable`
      }
      return null
    })
    expect([...destructuring, ...aliases]).toEqual([])
  })
})
