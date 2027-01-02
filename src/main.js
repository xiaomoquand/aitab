import { createApp } from 'vue'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './style.css'
import './motion/motion.css'
import './motion/theme.css'
import App from './App.vue'
import { applyDevCredentials } from './composables/useSettings.js'
import { warmRandomNoise } from './services/random.js'

// 开发期从 .env.local 注入默认天气凭据（生产构建中该函数直接返回，不会请求任何地址）
applyDevCredentials().finally(() => {
  createApp(App).mount('#app')
  // 后台预热一次外部物理噪声池（失败自动退回系统 CSPRNG，不影响界面）
  warmRandomNoise()
})
