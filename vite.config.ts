import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiOrigin = (env.VITE_API_ORIGIN || 'https://api.deepseek.com').replace(/\/+$/, '')
  // 单文件构建用于 file:// 场景：JS/CSS（含懒加载模块）全部内联，且不注册 Service Worker。
  const singleFile = mode === 'singlefile'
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
    plugins: [vue(), ...(singleFile ? [viteSingleFile({ removeViteModuleLoader: true })] : [pwa])],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    define: {
      __API_ORIGIN__: JSON.stringify(apiOrigin),
    },
    base: singleFile ? './' : env.VITE_BASE_PATH || './',
    build: singleFile
      ? {
          outDir: 'dist-singlefile',
        }
      : undefined,
    server: {
      port: 8090,
    },
  }
})
