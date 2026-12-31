<template>
  <button
    class="ui-btn"
    :class="[variant, size, { block }]"
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
  >
    <span v-if="loading" class="ui-btn-spinner" aria-hidden="true"><Icon name="refresh" :size="15" /></span>
    <slot name="icon" />
    <slot />
  </button>
</template>

<script setup>
/**
 * 按钮：primary（液态玻璃 / 纯色）/ secondary（填充）/ plain（无边框）/ danger
 * 按压反馈走 CSS :active（按下即反馈，不等松手）；进场 / 状态变化由父级用 motion 处理。
 */
import Icon from '../Icon.vue'

defineProps({
  variant: { type: String, default: 'secondary' }, // primary | secondary | plain | danger
  size: { type: String, default: '' }, // sm | md | ''
  type: { type: String, default: 'button' },
  block: Boolean,
  disabled: Boolean,
  loading: Boolean,
})
</script>

<style scoped>
.ui-btn.plain.danger {
  color: var(--red);
}
.ui-btn-spinner {
  display: inline-grid;
  place-items: center;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
