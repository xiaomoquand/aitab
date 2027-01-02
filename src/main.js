import { createApp } from 'vue'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './style.css'
import './motion/motion.css'
import './motion/theme.css'
import './overlays/overlay.css'
import App from './App.vue'
import OverlayApp from './overlays/OverlayApp.vue'
import { applyDevCredentials } from './composables/useSettings.js'
import { warmRandomNoise } from './services/random.js'

/* 桌面浮层窗口（?overlay=rollcall|timer|screen）：独立透明窗口，只挂载对应浮层，不启动主界面 */
const overlayName = (() => {
  try { return new URLSearchParams(window.location.search).get('overlay') || '' } catch { return '' }
})()

if (overlayName) {
  document.documentElement.classList.add('overlay-mode')
  createApp(OverlayApp, { overlay: overlayName }).mount('#app')
} else {
  // 开发期从 .env.local 注入默认天气凭据（生产构建中该函数直接返回，不会请求任何地址）
  applyDevCredentials().finally(() => {
    createApp(App).mount('#app')
    // 后台预热一次外部物理噪声池（失败自动退回系统 CSPRNG，不影响界面）
    warmRandomNoise()
  })
}
