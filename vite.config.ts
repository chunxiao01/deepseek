import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), vueJsx(), VitePWA({
    registerType: 'autoUpdate',
    manifest: {
      name: 'DeepSeek Chat',
      short_name: 'DS C',
      description: '基于 DeepSeek 的轻量级 AI 聊天前端',
      theme_color: '#ffffff',
      background_color: '#ffffff',
      display: 'standalone',
      start_url: './#/',
      scope: './',
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    },
    workbox: {
      // 需要预缓存的文件类型
      globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
      // 运行时缓存：可以对 API 请求或特定资源做策略，这里先留空，按需添加
      runtimeCaching: []
    }
  })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    __API_ORIGIN__: JSON.stringify('https://api.deepseek.com'),
  },
  base: process.env.VITE_BASE_PATH || './',
  server: {
    port: 8090,
  },
})
