<template>
  <div class="toast-stack">
    <TransitionGroup name="toast-item">
      <div v-for="t in toastState.items" :key="t.id" class="toast" :class="[t.type, { leaving: t.leaving }]">
        <Icon :name="t.type === 'success' ? 'check-circle' : t.type === 'error' ? 'warning' : 'info'" :size="15" />
        <span>{{ t.message }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup>
import Icon from './Icon.vue'
import { useToast } from '../composables/useToast.js'
const { toastState } = useToast()
</script>

<style scoped>
.toast-item-enter-active,
.toast-item-leave-active {
  transition: transform var(--dur-4) var(--ease-apple), opacity var(--dur-4) var(--ease-apple);
}
.toast-item-enter-from {
  opacity: 0;
  transform: translateY(-12px) scale(0.92);
}
.toast-item-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.95);
}
</style>
