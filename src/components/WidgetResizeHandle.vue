<template>
  <div
    class="w-resize"
    title="拖动调整大小"
    draggable="false"
    @pointerdown.stop="$emit('resize-start', $event)"
    @dragstart.stop.prevent
    @click.stop
  />
  <span v-if="resizing" class="w-size-badge">{{ cols }} × {{ rows }}</span>
</template>

<script setup>
defineProps({
  cols: { type: Number, default: 0 },
  rows: { type: Number, default: 0 },
  resizing: { type: Boolean, default: false },
})
defineEmits(['resize-start'])
</script>

<style scoped>
.w-resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 36px;
  height: 36px;
  z-index: 6;
  cursor: nwse-resize;
  touch-action: none;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  color: var(--accent);
}
.w-resize::before {
  content: '';
  width: 18px;
  height: 18px;
  margin: 0 5px 5px 0;
  border-right: 2.5px solid currentColor;
  border-bottom: 2.5px solid currentColor;
  border-bottom-right-radius: var(--r-xl);
  opacity: 0.7;
  transition: opacity var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .w-resize:hover::before {
    opacity: 1;
  }
}
.w-resize:active::before {
  transform: scale(var(--press-scale));
}
.w-size-badge {
  position: absolute;
  left: 12px;
  bottom: 10px;
  z-index: 7;
  padding: var(--gh) var(--g2);
  border-radius: var(--r-sm);
  font-size: var(--t-caption);
  font-weight: var(--fw-semibold);
  color: var(--paper);
  background: var(--ink);
  pointer-events: none;
  font-variant-numeric: tabular-nums;
}
</style>
