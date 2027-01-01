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
  border-radius: var(--r-xl);
  background: var(--ink);
  border: 0;
  animation: weIn var(--dur-3) var(--ease-out) backwards;
}
@keyframes weIn {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: none; }
}
.we-btn {
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: var(--r-md);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--paper);
  transition: background var(--dur-1) var(--ease-out-quart), transform var(--dur-1) var(--ease-out-quart), opacity var(--dur-1) var(--ease-out-quart);
}
/* 触控热区：视觉 28px + 间距 8px → 可点区域 36px（≈屏幕 44px），相邻按钮不重叠 */
.we-btn::after {
  content: '';
  position: absolute;
  inset: -4px;
}
@media (hover: hover) {
  .we-btn:hover:not(:disabled) {
    background: color-mix(in oklch, var(--paper) 18%, var(--ink));
  }
}
.we-btn:active:not(:disabled) {
  transform: scale(var(--press-scale));
}
.we-btn:disabled {
  opacity: 0.32;
  cursor: default;
}
.we-btn.danger {
  background: var(--accent);
  color: var(--on-accent);
}
@media (hover: hover) {
  .we-btn.danger:hover:not(:disabled) {
    background: var(--accent);
    opacity: 0.86;
  }
}
</style>
