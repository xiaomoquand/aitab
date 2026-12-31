<template>
  <nav class="sidenav">
    <div class="nav-group">
      <button
        v-for="item in mainItems"
        :key="item.id"
        class="nav-item"
        :class="{ active: active === item.id }"
        @click="$emit('navigate', item.id)"
      >
        <span class="nav-pill">
          <Icon :name="item.icon" :size="22" />
        </span>
        <span class="nav-label">{{ item.label }}</span>
      </button>
    </div>

    <div class="nav-group bottom">
      <button
        class="nav-item"
        :class="{ active: active === 'settings' }"
        @click="$emit('navigate', 'settings')"
      >
        <span class="nav-pill">
          <Icon name="gear" :size="22" />
        </span>
        <span class="nav-label">设置</span>
      </button>
    </div>
  </nav>
</template>

<script setup>
import Icon from './Icon.vue'

defineProps({ active: String })
defineEmits(['navigate'])

const mainItems = [
  { id: 'home', icon: 'home', label: '主页' },
  { id: 'files', icon: 'folder', label: '文件' },
  { id: 'ai', icon: 'sparkles', label: 'AI 助手' },
  { id: 'tools', icon: 'grid', label: '工具箱' },
]
</script>

<style scoped>
/* 浮空液态玻璃导航轨 */
.sidenav {
  width: 78px;
  flex: none;
  margin: 2px 0 12px 12px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 10px 7px 12px;
  border-radius: 26px;
  background: linear-gradient(170deg, var(--sidebar-top), var(--sidebar-bottom));
  backdrop-filter: blur(28px) saturate(1.8);
  -webkit-backdrop-filter: blur(28px) saturate(1.8);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow);
  z-index: 5;
}
.nav-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 6px 0 5px;
  border-radius: 18px;
  color: var(--text-2);
  transition: color 0.22s ease, transform 0.15s ease;
  position: relative;
}
.nav-item:hover {
  color: var(--text-1);
}
.nav-item:active {
  transform: scale(var(--press-scale));
}
.nav-pill {
  width: 44px;
  height: 42px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform var(--dur-3) var(--ease-apple), opacity var(--dur-3) var(--ease-apple);
}
.nav-item:hover .nav-pill {
  background: var(--quick-bg);
}
.nav-label {
  font-size: var(--fs-sm);
  font-weight: 500;
  letter-spacing: 0.02em;
}
.nav-item.active {
  color: var(--accent);
}
.nav-item.active .nav-label {
  font-weight: 700;
}
.nav-item.active .nav-pill {
  background: linear-gradient(150deg, rgba(10, 132, 255, 0.24), rgba(100, 210, 255, 0.15));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72), inset 0 0 0 1px rgba(10, 132, 255, 0.22),
    0 6px 16px rgba(10, 132, 255, 0.22);
}
[data-theme='dark'] .nav-item.active .nav-pill {
  background: linear-gradient(150deg, rgba(48, 156, 255, 0.34), rgba(100, 210, 255, 0.12));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), inset 0 0 0 1px rgba(88, 178, 255, 0.28),
    0 6px 16px rgba(10, 132, 255, 0.28);
}
.bottom .nav-item.active {
  color: var(--text-1);
}
.bottom .nav-item.active .nav-pill {
  background: var(--quick-bg-hover);
  box-shadow: inset 0 1px 0 var(--glass-rim), inset 0 0 0 1px var(--glass-border);
}
</style>
