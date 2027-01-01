<template>
  <!-- 滚轮选择器：中间行大号加粗选中，上下行灰淡渐隐；支持拖拽 / 滚轮 / 点击 / 方向键 -->
  <div
    class="wheel"
    role="listbox"
    :aria-label="label"
    :data-wheel="label"
    tabindex="0"
    @wheel.prevent="onWheel"
    @keydown.up.prevent="step(-1)"
    @keydown.down.prevent="step(1)"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <div class="w-vp">
      <div class="w-strip" :class="{ drag: dragging }" :style="stripStyle">
        <div
          v-for="v in values"
          :key="v"
          class="w-item"
          :class="itemCls(v)"
          :data-v="v"
          @click="onItemClick(v)"
        >{{ pad2(v) }}</div>
      </div>
    </div>
    <div class="w-rule" aria-hidden="true"></div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Number, default: 0 },
  min: { type: Number, default: 0 },
  max: { type: Number, required: true },
  label: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])

/* 几何：可见 5 行、行高 40px，选中行固定在第 3 行（索引 2） */
const ROW = 40
const CENTER = 2

const values = computed(() => Array.from({ length: props.max - props.min + 1 }, (_, i) => props.min + i))
const count = computed(() => values.value.length)

const idx = ref(clamp(props.modelValue - props.min))
const dragPx = ref(0)
const dragging = ref(false)

function clamp(i) {
  return Math.max(0, Math.min(count.value - 1, i))
}

/* 外部（预设按钮等）改值时同步滚轮位置 */
watch(() => props.modelValue, (v) => {
  idx.value = clamp(Number(v) - props.min)
  dragPx.value = 0
})

const stripStyle = computed(() => ({
  transform: `translateY(${CENTER * ROW - idx.value * ROW + dragPx.value}px)`,
}))

/* 视觉位置（含拖拽小数），用于按距离给各行上灰淡档位 */
const visualPos = computed(() => idx.value - dragPx.value / ROW)

function itemCls(v) {
  const d = Math.abs(v - props.min - visualPos.value)
  if (d < 0.55) return 'sel'
  const r = Math.round(d)
  if (r === 1) return 'n1'
  if (r === 2) return 'n2'
  return 'n3'
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function commit(i) {
  idx.value = clamp(i)
  dragPx.value = 0
  emit('update:modelValue', props.min + idx.value)
}

function step(d) {
  commit(idx.value + d)
}

let startY = 0
let moved = false
function onDown(e) {
  dragging.value = true
  moved = false
  startY = e.clientY
  e.currentTarget.setPointerCapture?.(e.pointerId)
}
function onMove(e) {
  if (!dragging.value) return
  const dy = e.clientY - startY
  if (Math.abs(dy) > 6) moved = true
  dragPx.value = dy
}
function onUp() {
  if (!dragging.value) return
  dragging.value = false
  commit(idx.value - Math.round(dragPx.value / ROW))
}
function onItemClick(v) {
  if (moved) return
  commit(v - props.min)
}
function onWheel(e) {
  if (Math.abs(e.deltaY) < 2) return
  /* 滚轮向下 ≈ 拖拽向下：显示更小（更早）的值 */
  step(e.deltaY > 0 ? -1 : 1)
}
</script>

<style scoped>
.wheel {
  position: relative;
  width: 100%;
  height: calc(var(--wh-row, 40px) * 5);
  border-radius: var(--r-lg);
  outline-offset: 2px;
}
.wheel:focus-visible {
  outline: 2px solid var(--accent);
}
.w-vp {
  height: 100%;
  overflow: hidden;
  touch-action: none;
  cursor: grab;
  user-select: none;
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 24%, #000 76%, transparent 100%);
  mask-image: linear-gradient(to bottom, transparent 0, #000 24%, #000 76%, transparent 100%);
}
.wheel:active .w-vp {
  cursor: grabbing;
}
.w-strip {
  transition: transform var(--dur-2) var(--ease-out);
  will-change: transform;
}
.w-strip.drag {
  transition: none;
}
.w-item {
  height: var(--wh-row, 40px);
  line-height: var(--wh-row, 40px);
  text-align: center;
  font-size: 22px;
  font-weight: 600;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out-quart), opacity var(--dur-1) var(--ease-out-quart), font-size var(--dur-1) var(--ease-out-quart);
}
.w-item.sel {
  color: var(--ink);
  font-weight: 750;
  font-size: 30px;
}
.w-item.n1 {
  color: var(--ink-2);
}
.w-item.n2 {
  color: var(--ink-3);
  opacity: 0.55;
}
.w-item.n3 {
  opacity: 0.2;
}
/* 选中行上下两根发丝线 */
.w-rule {
  position: absolute;
  left: 6px;
  right: 6px;
  top: calc(var(--wh-row, 40px) * 2);
  height: var(--wh-row, 40px);
  box-shadow: inset 0 1px 0 var(--rule), inset 0 -1px 0 var(--rule);
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .w-strip,
  .w-item {
    transition-duration: 0.01ms !important;
  }
}
</style>
