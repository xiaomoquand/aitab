<template>
  <div class="tm-root">
    <!-- 正计时 / 倒计时切换（计时状态已统一放到顶栏灵动岛） -->
    <UiTabs :tabs="modeTabs" label="计时模式" :model-value="mode" @update:model-value="switchMode" />

    <!-- 环形进度表盘 -->
    <div class="dial-card card" :class="{ warn: isWarn, done: finished }">
      <div class="dial-wrap">
        <svg class="dial-svg" viewBox="0 0 240 240">
          <circle cx="120" cy="120" :r="radius" class="dial-track" />
          <circle
            cx="120" cy="120" :r="radius"
            class="dial-arc"
            :class="{ warnArc: isWarn, doneArc: finished }"
            :stroke-dasharray="circumference"
            :stroke-dashoffset="dashOffset"
          />
        </svg>
        <div class="dial-center">
          <div class="time-text" :class="{ 'small-h': displayText.length > 5 }">{{ displayText }}</div>
          <p class="dial-state">
            <span v-if="finished" class="st-done">时间到！</span>
            <span v-else-if="running" class="st-run">{{ mode === 'countdown' ? '倒计时进行中…' : '正计时进行中…' }}</span>
            <span v-else-if="active">已暂停</span>
            <span v-else>{{ mode === 'countdown' ? '请选择预设或设定时间' : '点击开始计时' }}</span>
          </p>
        </div>
      </div>
    </div>

    <!-- 控制按钮 -->
    <div class="ctrl-grid">
      <button class="btn btn-primary main-ctrl" :disabled="mode === 'countdown' && !countdownSet" @click="toggleRun">
        <Icon :name="running ? 'pause' : 'play'" :size="18" />
        {{ running ? '暂停' : (active ? '继续' : '开始') }}
      </button>
      <button class="btn btn-ghost" @click="doReset"><Icon name="refresh" :size="16" /> 重置</button>
    </div>
    <div v-if="mode === 'countdown' && countdownSet" class="ctrl-extra">
      <button class="btn btn-outline btn-block" @click="restartCountdown">重新倒计时（{{ formatSeconds(countdownTotal) }}）</button>
    </div>

    <!-- 倒计时预设与自定义 -->
    <div v-if="mode === 'countdown'" class="card preset-card">
      <p class="sec-label">快捷时长 <span>点击立即开始倒计时</span></p>
      <div class="preset-chips">
        <button
          v-for="m in presets"
          :key="m"
          class="chip"
          :class="{ active: countdownTotal === m * 60 && mode === 'countdown' }"
          @click="applyPreset(m)"
        >{{ m }} 分钟</button>
      </div>
      <p class="sec-label sec-gap">自定义时间 <span>拖动、滚轮或点击数字选择</span></p>
      <div class="wheel-row">
        <div class="wheel-col">
          <WheelPicker v-model="ch" :max="99" label="时" />
          <span class="wheel-unit">时</span>
        </div>
        <div class="wheel-colon" aria-hidden="true">:</div>
        <div class="wheel-col">
          <WheelPicker v-model="cm" :max="59" label="分" />
          <span class="wheel-unit">分</span>
        </div>
        <div class="wheel-colon" aria-hidden="true">:</div>
        <div class="wheel-col">
          <WheelPicker v-model="cs" :max="59" label="秒" />
          <span class="wheel-unit">秒</span>
        </div>
      </div>
      <button class="btn btn-primary btn-block set-btn" :disabled="customTotal <= 0" @click="applyCustom">设定并开始</button>
    </div>

    <div class="bg-tip">
      <Icon name="clock" :size="15" color="var(--accent)" />
      <span>后台运行中，离开本页或关闭面板不会中断计时，到点自动响铃提醒。</span>
    </div>

    <button class="btn btn-ghost btn-block fs-entry" @click="fullscreen = true">
      <Icon name="expand" :size="17" /> 全屏大字模式
    </button>

    <Teleport to="body">
      <div v-if="fullscreen" class="fullscreen-stage tm-fs" :class="{ warn: isWarn, done: finished }">
        <div class="tm-fs-top">
          <span class="tm-fs-pill">{{ mode === 'countdown' ? '课堂倒计时' : '课堂正计时' }}{{ running ? ' · 计时中' : ' · 已暂停/待开始' }}</span>
          <button class="tm-fs-exit" @click="fullscreen = false"><Icon name="shrink" :size="20" /> 退出全屏 (ESC)</button>
        </div>

        <div class="tm-fs-mid">
          <div class="tm-fs-ring-box">
            <svg class="tm-fs-svg" viewBox="0 0 240 240">
              <circle cx="120" cy="120" :r="radius" class="fs-track" />
              <circle
                cx="120" cy="120" :r="radius"
                class="dial-arc"
                :class="{ warnArc: isWarn, doneArc: finished }"
                :stroke-dasharray="circumference"
                :stroke-dashoffset="dashOffset"
              />
            </svg>
            <div class="tm-fs-time-wrap">
              <div class="tm-fs-time" :class="{ 'long-t': displayText.length > 5 }">{{ displayText }}</div>
              <p class="tm-fs-state">{{ finished ? '时间到啦！' : (running ? (isWarn ? '最后 30 秒，加油！' : '时间流逝中…') : '已暂停 · 点击继续') }}</p>
            </div>
          </div>
        </div>

        <div class="tm-fs-bottom">
          <div v-if="mode === 'countdown'" class="tm-fs-presets">
            <button v-for="m in presets" :key="m" class="tm-fs-chip" :class="{ active: countdownTotal === m * 60 }" @click="applyPreset(m)">{{ m }}分钟</button>
          </div>
          <div class="tm-fs-btns">
            <button class="tm-fs-btn primary" :disabled="mode === 'countdown' && !countdownSet" @click="toggleRun">
              <Icon :name="running ? 'pause' : 'play'" :size="28" /> {{ running ? '暂停' : (active ? '继续' : '开始') }}
            </button>
            <button class="tm-fs-btn" @click="restartOrReset">
              <Icon name="refresh" :size="26" /> 重新计时
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import Icon from '../Icon.vue'
import UiTabs from '../ui/UiTabs.vue'
import WheelPicker from '../ui/WheelPicker.vue'
import { useTimer } from '../../composables/useTimer.js'
import { playClick } from '../../services/sound.js'
import { useFullscreenEsc } from './fullscreenEsc.js'

const {
  mode, running, countdownTotal, countdownSet, elapsedSec, remainingSec, finished, active,
  start, pause, reset, setMode, startCountdown, formatSeconds,
} = useTimer()

const props = defineProps({ payload: { type: Object, default: null } })
const fullscreen = ref(false)
const presets = [1, 3, 5, 10, 15, 25]
const ch = ref(0)
const cm = ref(5)
const cs = ref(0)

const radius = 104
const circumference = 2 * Math.PI * radius

const customTotal = computed(() => (Math.max(0, Number(ch.value) || 0) * 3600) + (Math.max(0, Number(cm.value) || 0) * 60) + Math.max(0, Number(cs.value) || 0))
const displaySec = computed(() => (mode.value === 'countdown' ? remainingSec.value : elapsedSec.value))
const displayText = computed(() => formatSeconds(displaySec.value))

const progress = computed(() => {
  if (mode.value === 'countdown') {
    if (!countdownSet.value || countdownTotal.value <= 0) return 1
    return Math.max(0, Math.min(1, remainingSec.value / countdownTotal.value))
  }
  return running.value || elapsedSec.value > 0 ? (elapsedSec.value % 60) / 60 : 0
})
const dashOffset = computed(() => circumference * (1 - progress.value))

const isWarn = computed(() => mode.value === 'countdown' && countdownSet.value && remainingSec.value > 0 && remainingSec.value <= 30)

function switchMode(m) {
  playClick()
  setMode(m)
}
function toggleRun() {
  playClick()
  if (running.value) pause()
  else start()
}
function doReset() {
  playClick()
  reset()
}
function restartCountdown() {
  if (countdownTotal.value > 0) startCountdown(countdownTotal.value)
}
function restartOrReset() {
  if (mode.value === 'countdown' && countdownTotal.value > 0) restartCountdown()
  else { reset(); start() }
}
function applyPreset(m) {
  ch.value = 0; cm.value = m; cs.value = 0
  startCountdown(m * 60)
}
function applyCustom() {
  const total = customTotal.value
  if (total > 0) startCountdown(total)
}

useFullscreenEsc(fullscreen, () => { fullscreen.value = false })

const modeTabs = [
  { value: 'countup', label: '正计时', icon: 'timer' },
  { value: 'countdown', label: '倒计时', icon: 'bell' },
]
</script>

<style scoped>
.tm-root { display: flex; flex-direction: column; gap: var(--g3); }

.dial-card { padding: var(--g4) var(--g3); display: flex; justify-content: center; }
.dial-card.warn { border-color: var(--accent); background: var(--accent-soft); }
.dial-card.done { border-color: var(--accent); }
.dial-wrap { position: relative; width: 238px; height: 238px; }
.dial-svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.dial-track { fill: none; stroke: var(--paper-4); stroke-width: 11; }
.fs-track { fill: none; stroke: var(--n-30); stroke-width: 6; }
.dial-arc { fill: none; stroke: var(--accent); stroke-width: 11; stroke-linecap: round; transition: stroke-dashoffset 0.24s linear, stroke var(--dur-1) var(--ease-out-quart); }
.warnArc { stroke: var(--accent) !important; }
.doneArc { stroke: var(--accent) !important; }
.dial-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.time-text { font-size: 52px; font-weight: var(--fw-bold); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: var(--ink); }
.time-text.small-h { font-size: 42px; }
.warn .time-text, .done .time-text { color: var(--accent-text); animation: warnPulse 1.2s ease-in-out infinite; }
.done .time-text { animation: none; }
@keyframes warnPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
.dial-state { margin-top: 8px; font-size: var(--fs-lg); color: var(--text-3); font-weight: 600; }
.st-run { color: var(--ink-2); }
.st-done { color: var(--accent-text); font-weight: var(--fw-bold); font-size: 15px; }

.ctrl-grid { display: grid; grid-template-columns: 1.6fr 1fr; gap: var(--g3); }
.main-ctrl { height: var(--ctl-xl); font-size: var(--t-body); border-radius: var(--r-xl); }
.ctrl-grid .btn-ghost { height: var(--ctl-xl); font-size: var(--t-body); border-radius: var(--r-xl); }

.preset-card { padding: var(--g4); }
.sec-label { font-size: var(--t-callout); line-height: var(--lh-callout); font-weight: var(--fw-semibold); color: var(--text-2); margin-bottom: var(--g3); }
.sec-gap { margin-top: var(--g4); }
.sec-label span { font-weight: 400; font-size: var(--fs-sm); color: var(--text-3); margin-left: 6px; }
.preset-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.preset-chips .chip { cursor: pointer; }
/* 自定义时间滚轮：三列滚轮 + 冒号分隔，下方通栏「设定并开始」 */
.wheel-row {
  display: flex;
  align-items: flex-start;
  gap: var(--g1);
}
.wheel-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.wheel-unit {
  font-size: var(--fs-md);
  color: var(--text-3);
}
.wheel-colon {
  flex: none;
  height: calc(40px * 5);
  display: flex;
  align-items: center;
  font-size: 26px;
  font-weight: 700;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.set-btn {
  margin-top: var(--g3);
  height: var(--ctl-xl);
  font-size: var(--t-body);
}

.bg-tip { display: flex; align-items: flex-start; gap: var(--g2); padding: var(--g3); border-radius: var(--r-xl); background: var(--paper-2); box-shadow: inset 0 0 0 1px var(--rule); font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--ink-2); }
.bg-tip .icon-bi { flex: none; margin-top: var(--gh); }
.fs-entry { height: var(--ctl-xl); font-size: var(--t-body); }

/* 全屏计时 */
.tm-fs { align-items: center; justify-content: space-between; padding: 32px 44px 40px; transition: background 0.4s ease; }
.tm-fs.warn,
.tm-fs.done { background: var(--n-15); }
.tm-fs-top { width: 100%; display: flex; justify-content: space-between; align-items: center; }
.tm-fs-pill { font-size: 22px; font-weight: 600; padding: 10px 22px; border-radius: var(--r-pill); background: var(--n-24); color: var(--n-98); }
.tm-fs-exit { display: inline-flex; align-items: center; gap: 8px; padding: 12px 24px; border-radius: var(--r-pill); background: var(--n-24); color: var(--n-98); font-size: var(--fs-3xl); font-weight: 600; cursor: pointer; transition: background var(--dur-1) var(--ease-out-quart); }
@media (hover: hover) {
  .tm-fs-exit:hover { background: var(--n-30); }
}
.tm-fs-mid { flex: 1; display: flex; align-items: center; justify-content: center; width: 100%; }
.tm-fs-ring-box { position: relative; width: min(76vh, 82vw, 640px); aspect-ratio: 1 / 1; }
.tm-fs-svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.tm-fs-svg .dial-arc { stroke-width: 6; stroke: var(--n-98); }
.tm-fs-svg .warnArc, .tm-fs-svg .doneArc { stroke: var(--accent) !important; }
.tm-fs-time-wrap { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.tm-fs-time { font-size: clamp(76px, 13vw, 150px); font-weight: var(--fw-bold); font-variant-numeric: tabular-nums; line-height: 1; letter-spacing: -0.02em; color: var(--n-98); }
.tm-fs-time.long-t { font-size: clamp(64px, 11vw, 125px); }
.tm-fs.warn .tm-fs-time { color: var(--accent); animation: fsPulse 1.2s ease-in-out infinite; }
.tm-fs.done .tm-fs-time { color: var(--accent); animation: none; }
@keyframes fsPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
.tm-fs-state { margin-top: 22px; font-size: 26px; color: var(--n-72); font-weight: 600; }
.tm-fs-bottom { width: 100%; max-width: 900px; display: flex; flex-direction: column; align-items: center; gap: 20px; }
.tm-fs-presets { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
.tm-fs-chip { padding: 10px 22px; border-radius: var(--r-pill); background: var(--n-19); color: var(--n-98); font-size: 20px; font-weight: 600; cursor: pointer; border: 1px solid var(--n-30); transition: background var(--dur-1) var(--ease-out-quart), color var(--dur-1) var(--ease-out-quart), border-color var(--dur-1) var(--ease-out-quart); }
.tm-fs-chip.active { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
.tm-fs-btns { display: grid; grid-template-columns: 1.5fr 1fr; gap: 18px; width: 100%; }
.tm-fs-btn { height: 82px; border-radius: var(--r-3xl); background: var(--n-24); color: var(--n-98); font-size: var(--fs-5xl); font-weight: var(--fw-bold); display: flex; align-items: center; justify-content: center; gap: 12px; cursor: pointer; transition: opacity var(--dur-1) var(--ease-out-quart), transform var(--dur-1) var(--ease-out-quart); }
.tm-fs-btn:active:not(:disabled) { transform: scale(var(--press-scale)); }
.tm-fs-btn.primary { background: var(--accent); color: var(--on-accent); }
.tm-fs-btn:disabled { opacity: 0.4; }
</style>
