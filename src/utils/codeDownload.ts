import { saveBlob, type SaveBlobResult } from './saveBlob'

const extensionAliases: Record<string, string> = {
  bash: 'sh',
  console: 'txt',
  html: 'html',
  javascript: 'js',
  json: 'json',
  jsx: 'jsx',
  markdown: 'md',
  mermaid: 'mmd',
  plaintext: 'txt',
  python: 'py',
  shell: 'sh',
  text: 'txt',
  tsx: 'tsx',
  typescript: 'ts',
  vue: 'vue',
  xml: 'xml',
  yaml: 'yml',
}

const extensionFor = (infostring: string) => {
  const token = infostring.trim().split(/\s+/)[0]?.toLowerCase().replace(/^language-/, '') ?? ''
  if (!token) {
    return 'txt'
  }
  const mapped = extensionAliases[token] ?? token
  return /^[a-z0-9+#_.-]{1,16}$/i.test(mapped) ? mapped : 'txt'
}

/** 把代码块原文保存成本地文件；原生 App 使用已注入的下载桥，浏览器走 Blob 下载。 */
export const downloadCodeFile = (
  code: string,
  infostring: string
): Promise<SaveBlobResult> => {
  const blob = new Blob([code], { type: 'text/plain;charset=utf-8' })
  return saveBlob(blob, `code.${extensionFor(infostring)}`)
}
