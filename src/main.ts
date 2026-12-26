import { createApp } from 'vue'
import App from './App.vue'
import { setupTheme } from '@/composables/useTheme'
import { ensureKatex } from '@/services/markdown'
import { pinia } from '@/stores/pinia'
import './assets/styles/theme.css'
import './assets/styles/global.css'

const app = createApp(App)
app.use(pinia)

ensureKatex()
setupTheme()

app.mount('#root')
