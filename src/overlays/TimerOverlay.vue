<template>
  <div class="to-root">
    <div class="to-card" :class="{ warn: isWarn, done: finished }">
      <div class="to-top">
        <div class="to-tabs no-drag" role="tablist" aria-label="计时模式">
          <button
            type="button"
            class="to-tab"
            :class="{ active: mode === 'countup' }"
            role="tab"
            :aria-selected="mode === 'countup'"
            @click="switchMode('countup')"
          >正计时</button>
          <button
            type="button"
            class="to-tab"
            :class="{ active: mode === 'countdown' }"
            role="tab"
            :aria-selected="mode === 'countdown'"
            @click="switchMode('countdown')"
          >倒计时</button>
        </div>
        <button type="button" class="to-close no-drag" title="关闭迷你计时" aria-label="关闭迷你计时" @click="close">
          <Icon name="x" :size="12" />
        </button>
      </div>

      <div class="to-main">
        <div
          class="to-time no-drag"
          :class="{ 'long': displayText.length > 5, dragging }"
          role="slider"
          tabindex="-1"
          :aria-label="mode === 'countdown' ? '上下滑动调整倒计时时长' : '上下滑动调整已计时长'"
          :aria-valuenow="displaySec"
          title="上下滑动数字调整时间（每次 1 分钟）"
          @pointerdown="onDragStart"
          @pointermove="onDragMove"
          @pointerup="onDragEnd"
          @pointercancel="onDragEnd"
          @wheel.prevent="onWheel"
        >{{ displayText }}</div>
        <div class="to-ctrls no-drag">
          <button
            type="button"
            class="to-btn primary"
            :disabled="mode === 'countdown' && !countdownSet && !finished"
            :title="running ? '暂停' : (finished ? '重新开始' : (active ? '继续' : '开始'))"
            :aria-label="running ? '暂停' : '开始'"
            @click="toggleRun"
          >
            <Icon :name="running ? 'pause' : 'play'" :size="15" />
          </button>
          <button type="button" class="to-btn" title="重置" aria-label="重置" @click="doReset">
            <Icon name="refresh" :size="14" />
          </button>
        </div>
      </div>

      <div class="to-bottom no-drag">
        <template v-if="mode === 'countdown'">
          <button
            v-for="m in presets"
            :key="m"
            type="button"
            class="to-chip"
            :class="{ active: countdownTotal === m * 60 && mode === 'countdown' }"
            :title="`立即开始 ${m} 分钟倒计时`"
            @click="applyPreset(m)"
          >{{ m }} 分</button>
        </template>
        <p v-else class="to-hint">
          <span v-if="finished">时间到！</span>
          <span v-else-if="running">正计时进行中</span>
          <span v-else-if="active">已暂停 · 点继续接着走</span>
          <span v-else>点开始计时</span>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
/* 小黑头顶的迷你计时浮层（「快捷计时」菜单动作）：
   与主界面共用同一份计时状态（useTimer 的 BroadcastChannel 跨窗口同步），
   但响铃 / 系统通知由主窗口统一播报（configureTimer silentFinish），避免双窗口响两声。 */
import { computed, ref } from 'vue'
import Icon from '../components/Icon.vue'
import { useTimer, configureTimer } from '../composables/useTimer.js'

configureTimer({ silentFinish: true })

const {
  mode, running, countdownTotal, countdownSet, elapsedSec, remainingSec, finished, active,
  start, pause, reset, setMode, startCountdown, setTimerSeconds, formatSeconds,
} = useTimer()

const presets = [1, 3, 5, 10]
const displaySec = computed(() => (mode.value === 'countdown' ? remainingSec.value : elapsedSec.value))
const displayText = computed(() => formatSeconds(displaySec.value))
const isWarn = computed(() => mode.value === 'countdown' && countdownSet.value && remainingSec.value > 0 && remainingSec.value <= 30)

/* 滑动数字调整时间：在时间数字上按住上下拖动（每 20px = 1 分钟，向上加、向下减），
   鼠标滚轮同样每格 ±1 分钟；倒计时改剩余时长，正计时改已走时长。 */
const STEP_PX = 20
const STEP_SEC = 60
const dragging = ref(false)
let dragPointerId = null
let dragStartY = 0
let dragBaseSec = 0
let dragLastSteps = 0

function baseSeconds() {
  if (mode.value === 'countdown') return running.value ? remainingSec.value : countdownTotal.value
  return elapsedSec.value
}
function onDragStart(e) {
  if (e.button != null && e.button !== 0) return
  dragPointerId = e.pointerId
  dragStartY = e.clientY
  dragBaseSec = baseSeconds()
  dragLastSteps = 0
  dragging.value = true
  try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
  e.preventDefault()
}
function onDragMove(e) {
  if (!dragging.value || e.pointerId !== dragPointerId) return
  const steps = Math.trunc((dragStartY - e.clientY) / STEP_PX)
  if (steps === dragLastSteps) return
  dragLastSteps = steps
  setTimerSeconds(dragBaseSec + steps * STEP_SEC)
}
function onDragEnd(e) {
  if (!dragging.value) return
  if (e && e.pointerId != null && e.pointerId !== dragPointerId) return
  dragging.value = false
  dragPointerId = null
  dragLastSteps = 0
}
function onWheel(e) {
  const dir = e.deltaY < 0 ? 1 : -1
  setTimerSeconds(baseSeconds() + dir * STEP_SEC)
}

function switchMode(m) {
  if (mode.value === m) return
  setMode(m)
}
function toggleRun() {
  if (running.value) {
    pause()
    return
  }
  if (finished.value) {
    startCountdown(countdownTotal.value || 300)
    return
  }
  start()
}
function doReset() {
  reset()
}
function applyPreset(m) {
  startCountdown(m * 60)
}
function close() {
  try { window.aitab?.closeOverlay?.('timer') } catch {}
}
</script>

<style scoped>
.to-root {
  width: 100%;
  height: 100%;
  padding: 4px;
}
.to-card {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 12px 10px;
  border-radius: 18px;
  background: var(--paper);
  border: 1px solid var(--rule-strong);
  color: var(--ink);
  font-family: var(--font-sans);
  -webkit-app-region: drag;
  transition: border-color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}
.to-card.warn {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.no-drag {
  -webkit-app-region: no-drag;
}
.to-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.to-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--r-pill);
  background: var(--fill-1);
}
.to-tab {
  height: 20px;
  padding: 0 9px;
  border-radius: var(--r-pill);
  font-size: 11px;
  line-height: 1;
  font-weight: 600;
  color: var(--text-3);
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}
.to-tab.active {
  background: var(--paper);
  color: var(--ink);
}
.to-close {
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--text-3);
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}
@media (hover: hover) {
  .to-close:hover {
    background: var(--fill-1);
    color: var(--ink);
  }
}
.to-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.to-time {
  font-size: 38px;
  line-height: 1;
  font-weight: 800;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
  white-space: nowrap;
  -webkit-app-region: no-drag;
  touch-action: none;
  cursor: ns-resize;
  user-select: none;
  -webkit-user-select: none;
  padding: 2px 5px;
  margin: -2px -5px;
  border-radius: 8px;
  transition: color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}
.to-time.dragging {
  color: var(--accent-text);
  background: var(--accent-soft);
}
.to-time.long {
  font-size: 31px;
}
.to-card.warn .to-time,
.to-card.done .to-time {
  color: var(--accent-text);
}
.to-card.warn .to-time {
  animation: toPulse 1.2s ease-in-out infinite;
}
@keyframes toPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
.to-ctrls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.to-btn {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--fill-1);
  color: var(--ink-2);
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out), transform var(--dur-1) var(--ease-out);
}
.to-btn.primary {
  width: 34px;
  height: 34px;
  background: var(--accent);
  color: var(--on-accent);
}
@media (hover: hover) {
  .to-btn:hover {
    background: var(--paper-3);
    color: var(--ink);
  }
  .to-btn.primary:hover {
    background: var(--accent);
    color: var(--on-accent);
  }
}
.to-btn:active:not(:disabled) {
  transform: scale(0.94);
}
.to-btn:disabled {
  opacity: 0.4;
}
.to-bottom {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 22px;
}
.to-chip {
  flex: 1;
  height: 22px;
  padding: 0 6px;
  border-radius: var(--r-pill);
  background: var(--fill-1);
  color: var(--text-2);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}
@media (hover: hover) {
  .to-chip:hover {
    background: var(--paper-3);
    color: var(--ink);
  }
}
.to-chip.active {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.to-hint {
  margin: 0;
  font-size: 11px;
  line-height: 1.3;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (prefers-reduced-motion: reduce) {
  .to-card.warn .to-time {
    animation: none;
  }
}
</style>
