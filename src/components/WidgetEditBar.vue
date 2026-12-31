<template>
  <div class="w-edit" @click.stop @dragstart.stop>
    <button
      class="we-btn"
      title="向左移动"
      aria-label="向左移动"
      :disabled="!canLeft"
      @click.stop="$emit('move', -1)"
    >
      <Icon name="chevron-left" :size="13" :stroke="2.4" />
    </button>
    <button
      class="we-btn"
      title="向右移动"
      aria-label="向右移动"
      :disabled="!canRight"
      @click.stop="$emit('move', 1)"
    >
      <Icon name="chevron-right" :size="13" :stroke="2.4" />
    </button>
    <button class="we-btn danger" title="隐藏组件" aria-label="隐藏组件" @click.stop="$emit('hide')">
      <Icon name="minus" :size="13" :stroke="2.8" />
    </button>
  </div>
</template>

<script setup>
import Icon from './Icon.vue'

defineProps({
  canLeft: { type: Boolean, default: false },
  canRight: { type: Boolean, default: false },
})
defineEmits(['move', 'hide'])
</script>

<style scoped>
.w-edit {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 8;
  display: flex;
  align-items: center;
  gap: var(--g2);
  padding: var(--gh);
  border-radius: var(--r-pill);
  background: rgba(38, 40, 48, 0.72);
  backdrop-filter: blur(16px) saturate(1.6);
  -webkit-backdrop-filter: blur(16px) saturate(1.6);
  border: 1px solid rgba(255, 255, 255, 0.2);
  box-shadow: 0 8px 20px rgba(20, 24, 40, 0.28);
  animation: weIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) backwards;
}
@keyframes weIn {
  from { opacity: 0; transform: scale(0.8); }
  to { opacity: 1; transform: scale(1); }
}
.we-btn {
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  transition: transform var(--dur-2) var(--ease-apple), opacity var(--dur-2) var(--ease-apple);
}
/* 触控热区：视觉 28px + 间距 8px → 可点区域 36px（≈屏幕 44px），相邻按钮不重叠 */
.we-btn::after {
  content: '';
  position: absolute;
  inset: -4px;
}
.we-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.2);
}
.we-btn:active:not(:disabled) {
  transform: scale(var(--press-scale));
}
.we-btn:disabled {
  opacity: 0.32;
  cursor: default;
}
.we-btn.danger {
  background: linear-gradient(135deg, #ff453a, #ff6b61);
  box-shadow: 0 3px 8px rgba(255, 59, 48, 0.4);
}
.we-btn.danger:hover {
  background: linear-gradient(135deg, #ff5b52, #ff7d74);
}
</style>
