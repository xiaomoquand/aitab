<template>
  <!-- 息屏层：全黑盖住全部界面，只留桌面上的小黑悬浮球；点悬浮球 / 点任意处 / ESC 唤醒 -->
  <div class="pet-sleep" @click="exitPetSleep">
    <Transition name="ps-fade">
      <p v-if="hint" class="ps-tip">已息屏 · 点一下桌面上的小黑即可唤醒</p>
    </Transition>
    <p class="ps-sub" :class="{ hide: !hint }">按 ESC 或点击任意位置也可退出</p>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { exitPetSleep } from '../services/petSleep.js'

const hint = ref(true)
let pollTimer = 0

async function pollState() {
  try {
    const r = await fetch('/__petwake/state', { cache: 'no-store' })
    const s = await r.json()
    if (!s || !s.ok) return
    /* 唤醒判定直接用服务端时间戳：armedTs 恒为最近一次 arm 的时间，
       期间任何 wakeTs > armedTs 都是真实点宠唤醒（不存在陈旧会话误判） */
    if (s.armed && s.wakeTs > s.armedTs) exitPetSleep()
  } catch {}
}

function onKey(e) {
  if (e.key === 'Escape') exitPetSleep()
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  pollState()
  pollTimer = setInterval(pollState, 600)
  setTimeout(() => (hint.value = false), 5000)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  clearInterval(pollTimer)
})
</script>

<style scoped>
.pet-sleep {
  position: fixed;
  inset: 0;
  z-index: 99;
  background: #050505;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.ps-tip {
  color: rgba(255, 255, 255, 0.82);
  font-size: 15px;
  font-weight: 650;
  letter-spacing: 0.02em;
}
.ps-sub {
  color: rgba(255, 255, 255, 0.32);
  font-size: 12px;
  transition: opacity var(--dur-5) var(--ease-out);
}
.ps-sub.hide {
  opacity: 0;
}
.ps-fade-leave-active {
  transition: opacity 1.4s var(--ease-out);
}
.ps-fade-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .ps-fade-leave-active,
  .ps-sub {
    transition-duration: 0.01ms !important;
  }
}
</style>
