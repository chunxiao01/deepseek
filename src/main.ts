import { createApp } from 'vue'
import App from './App.vue'
import { setupTheme } from '@/composables/useTheme'
import { ensureKatex } from '@/services/markdown'
import { bindBackDispatcher } from '@/services/backButton'
import { pinia } from '@/stores/pinia'
import './assets/styles/theme.css'
import './assets/styles/global.css'

/** app 构建已移除 PWA，清理旧版本 APK 留下的 Service Worker 和预缓存。 */
const cleanupLegacyServiceWorker = async () => {
  if (!('serviceWorker' in navigator)) {
    return
  }
  const registrations = await navigator.serviceWorker.getRegistrations()
  await Promise.all(registrations.map((registration) => registration.unregister()))
  if ('caches' in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map((key) => caches.delete(key)))
  }
}

if (import.meta.env.MODE === 'app') {
  void cleanupLegacyServiceWorker()
}

const app = createApp(App)
app.use(pinia)

ensureKatex()
setupTheme()
bindBackDispatcher()

app.mount('#root')
