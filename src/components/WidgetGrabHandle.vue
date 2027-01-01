<template>
  <div
    class="w-grab"
    :class="{ active: grabbing }"
    title="拖动移动组件"
    role="button"
    aria-label="拖动移动组件"
    draggable="false"
    @pointerdown.stop="$emit('grab-start', $event)"
    @dragstart.stop.prevent
    @click.stop
  >
    <span class="wg-dots" aria-hidden="true"><i /><i /><i /></span>
  </div>
</template>

<script setup>
defineProps({
  grabbing: { type: Boolean, default: false },
})
defineEmits(['grab-start'])
</script>

<style scoped>
/* 卡片顶缘居中的抓取把手（「···」胶囊，跨在卡片上沿）：
   视觉 44×16，热区向上扩展；压在上沿而不是卡内，避免和右上角编辑条在 2/3 列窄卡上打架 */
.w-grab {
  position: absolute;
  top: -8px;
  left: 50%;
  margin-left: -22px;
  z-index: 5;
  width: 44px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-pill);
  background: var(--ink);
  color: var(--paper);
  cursor: grab;
  touch-action: none;
  transition: background var(--dur-1) var(--ease-out), transform var(--dur-1) var(--ease-out);
}
.w-grab::after {
  content: '';
  position: absolute;
  left: -6px;
  right: -6px;
  top: -16px;
  bottom: 0;
}
@media (hover: hover) {
  .w-grab:hover {
    background: color-mix(in oklch, var(--paper) 16%, var(--ink));
  }
}
.w-grab.active {
  cursor: grabbing;
  transform: scale(var(--press-scale));
}
.wg-dots {
  display: flex;
  align-items: center;
  gap: 4px;
}
.wg-dots i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
}
</style>
