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
  border-bottom-right-radius: 14px;
  opacity: 0.85;
  transition: transform var(--dur-2) var(--ease-apple), opacity var(--dur-2) var(--ease-apple);
}
.w-resize:hover::before {
  transform: scale(1.12);
  opacity: 1;
}
.w-resize:active::before {
  transform: scale(var(--press-scale));
}
.w-size-badge {
  position: absolute;
  left: 12px;
  bottom: 10px;
  z-index: 7;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: var(--fs-sm);
  font-weight: 700;
  color: #fff;
  background: rgba(38, 40, 48, 0.78);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  pointer-events: none;
  font-variant-numeric: tabular-nums;
}
</style>
