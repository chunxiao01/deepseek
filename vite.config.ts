import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { VitePWA } from 'vite-plugin-pwa'

function appStripWebFavicon() {
  return {
    name: 'app-strip-web-favicon',
    transformIndexHtml(html: string) {
      return html.replace(/^[ \t]*<link\s+rel="icon"[^>]*>[ \t]*\r?\n/m, '')
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiOrigin = (env.VITE_API_ORIGIN || 'https://api.deepseek.com').replace(/\/+$/, '')
  // 单文件构建用于 file:// 场景：JS/CSS（含懒加载模块）全部内联，且不注册 Service Worker。
  const singleFile = mode === 'singlefile'
  // 应用多文件构建：不启用 viteSingleFile 和 PWA，使用固定相对 base，输出到独立目录。
  const appBuild = mode === 'app'
  const pwa = VitePWA({
    registerType: 'autoUpdate',
    manifest: {
      name: 'DeepSeek Chat',
      short_name: 'DS C',
      description: '基于 DeepSeek 的轻量级 AI 聊天前端',
      theme_color: '#ffffff',
      background_color: '#ffffff',
      display: 'standalone',
      start_url: './',
      scope: './',
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        {
          src: 'icons/icon-512-maskable.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    },
    workbox: {
      // 需要预缓存的文件类型
      globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
      // 运行时缓存：可以对 API 请求或特定资源做策略，这里先留空，按需添加
      runtimeCaching: [],
    },
  })

  return {
    plugins: [
      vue(),
      // app 构建只生成静态资源，不启用 PWA，也不再额外生成 sw.js。
      ...(singleFile
        ? [viteSingleFile({ removeViteModuleLoader: true })]
        : appBuild
          ? []
          : [pwa]),
      // App 图标和启动图由原生工程提供，Web 产物不需要浏览器标签页 favicon。
      ...(appBuild ? [appStripWebFavicon()] : []),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        // langium@3.3.1 深路径引用了 vscode-jsonrpc 的内部模块，但 pnpm 提升到的是 v10，
        // v10 的 exports 不允许这些路径；改指向 v10 的公共入口（两者导出兼容）。
        'vscode-jsonrpc/lib/common/events.js': 'vscode-jsonrpc',
        'vscode-jsonrpc/lib/common/cancellation.js': 'vscode-jsonrpc',
      },
    },
    define: {
      __API_ORIGIN__: JSON.stringify(apiOrigin),
    },
    // App 构建不携带 Web 端的 favicon、PWA 图标和 LICENSE；这些资源由原生工程或 Web 构建负责。
    publicDir: appBuild ? false : 'public',
    base: singleFile || appBuild ? './' : env.VITE_BASE_PATH || './',
    build: {
      // 华为 WebView 14.x 的内核是 Chromium 99：JS 也按 Chromium 99 降级转译，
      // 避免默认 baseline 目标（Chromium 111）生成旧内核不支持的语法。
      target: ['chrome99', 'edge99', 'firefox78', 'safari14', 'ios14'],
      // Chromium < 104 不支持 `(width >= 768px)` 这类媒体查询范围语法，
      // 显式指定较旧的 CSS 目标，让 Lightning CSS 输出传统的 min-width/max-width 写法。
      cssTarget: ['chrome87', 'edge87', 'firefox78', 'safari14', 'ios14'],
      ...(singleFile
        ? {
            outDir: 'dist-singlefile',
          }
        : appBuild
          ? {
              outDir: 'dist-app',
            }
          : {}),
    },
    server: {
      host: true,
      port: 8090,
    },
  }
})
