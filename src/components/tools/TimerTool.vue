<template>
  <div class="tm-root">
    <!-- 正计时 / 倒计时切换（计时状态已统一放到顶栏灵动岛） -->
    <div class="mode-tabs">
      <button class="mode-tab" :class="{ active: mode === 'countup' }" @click="switchMode('countup')">
        <Icon name="timer" :size="16" /> 正计时
      </button>
      <button class="mode-tab" :class="{ active: mode === 'countdown' }" @click="switchMode('countdown')">
        <Icon name="bell" :size="16" /> 倒计时
      </button>
    </div>

    <!-- 环形进度表盘 -->
    <div class="dial-card card" :class="{ warn: isWarn, done: finished }">
      <div class="dial-wrap">
        <svg class="dial-svg" viewBox="0 0 240 240">
          <defs>
            <linearGradient id="tmGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#ff9f0a" />
              <stop offset="100%" stop-color="#0a84ff" />
            </linearGradient>
          </defs>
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
            <span v-if="finished" class="st-done">⏰ 时间到！</span>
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
      <p class="sec-label" style="margin-top:14px">自定义时间</p>
      <div class="hms-row">
        <div class="hms-item"><input v-model.number="ch" type="number" min="0" max="99" class="form-input hms-input" /><span>时</span></div>
        <div class="hms-item"><input v-model.number="cm" type="number" min="0" max="59" class="form-input hms-input" /><span>分</span></div>
        <div class="hms-item"><input v-model.number="cs" type="number" min="0" max="59" class="form-input hms-input" /><span>秒</span></div>
        <button class="btn btn-primary set-btn" :disabled="customTotal <= 0" @click="applyCustom">设定并开始</button>
      </div>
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
              <p class="tm-fs-state">{{ finished ? '⏰ 时间到啦！' : (running ? (isWarn ? '最后 30 秒，加油！' : '时间流逝中…') : '已暂停 · 点击继续') }}</p>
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
</script>

<style scoped>
.tm-root { display: flex; flex-direction: column; gap: 13px; }
.mode-tabs { display: flex; background: var(--inset); padding: 4px; border-radius: 14px; gap: 4px; }
.mode-tab { flex: 1; height: 38px; border-radius: 11px; display: flex; align-items: center; justify-content: center; gap: 6px; font-size: var(--fs-xl); font-weight: 700; color: var(--text-3); cursor: pointer; transition: transform var(--dur-3) var(--ease-apple), opacity var(--dur-3) var(--ease-apple); }
.mode-tab.active { background: var(--card-solid); color: var(--text-1); box-shadow: 0 3px 10px rgba(0, 0, 0, 0.08); }

.dial-card { padding: 18px 12px 16px; display: flex; justify-content: center; }
.dial-card.warn { border-color: rgba(255, 59, 48, 0.4); background: linear-gradient(155deg, rgba(255, 59, 48, 0.08), rgba(255, 59, 48, 0.03)); }
.dial-card.done { border-color: var(--red); }
.dial-wrap { position: relative; width: 238px; height: 238px; }
.dial-svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.dial-track { fill: none; stroke: var(--inset); stroke-width: 11; }
.fs-track { fill: none; stroke: rgba(255, 255, 255, 0.12); stroke-width: 6; }
.dial-arc { fill: none; stroke: var(--accent); stroke-width: 11; stroke-linecap: round; transition: stroke-dashoffset 0.35s linear, stroke 0.25s ease; }
.warnArc { stroke: var(--red) !important; }
.doneArc { stroke: var(--red) !important; }
.dial-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.time-text { font-size: 52px; font-weight: 900; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: var(--text-1); }
.time-text.small-h { font-size: 42px; }
.warn .time-text, .done .time-text { color: var(--red); animation: breatheRed 1s ease-in-out infinite; }
.done .time-text { animation: none; }
@keyframes breatheRed { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.55; transform: scale(1.05); } }
.dial-state { margin-top: 8px; font-size: var(--fs-lg); color: var(--text-3); font-weight: 600; }
.st-run { color: var(--orange); }
.st-done { color: var(--red); font-weight: 800; font-size: 15px; }

.ctrl-grid { display: grid; grid-template-columns: 1.6fr 1fr; gap: 10px; }
.main-ctrl { height: 46px; font-size: var(--fs-2xl); border-radius: 14px; }
.ctrl-grid .btn-ghost { height: 46px; font-size: 15px; border-radius: 14px; }

.preset-card { padding: 14px; }
.sec-label { font-size: var(--fs-lg); font-weight: 700; color: var(--text-2); margin-bottom: 10px; }
.sec-label span { font-weight: 400; font-size: var(--fs-sm); color: var(--text-3); margin-left: 6px; }
.preset-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.preset-chips .chip { cursor: pointer; height: 32px; font-size: var(--fs-lg); padding: 0 13px; }
.hms-row { display: flex; align-items: center; gap: 7px; }
.hms-item { flex: 1; min-width: 0; display: flex; align-items: center; gap: 4px; }
.hms-input { text-align: center; padding: 0 4px; font-size: var(--fs-2xl); font-weight: 700; height: 42px; }
.hms-item span { font-size: var(--fs-md); color: var(--text-3); flex: none; }
.set-btn { flex: none; height: 42px; padding: 0 13px; font-size: var(--fs-lg); margin-left: 2px; }

.bg-tip { display: flex; align-items: flex-start; gap: 7px; padding: 10px 12px; border-radius: 12px; background: var(--accent-soft); font-size: var(--fs-md); line-height: 1.5; color: var(--text-2); }
.bg-tip .icon-bi { flex: none; margin-top: 1px; }
.fs-entry { height: 44px; font-size: var(--fs-xl); }

/* 全屏计时 */
.tm-fs { align-items: center; justify-content: space-between; padding: 32px 44px 40px; transition: background 0.4s ease; }
.tm-fs.warn { background: radial-gradient(1000px 700px at 50% 20%, #5c1418 0%, #1c080b 65%, #0b0506 100%); }
.tm-fs.done { background: radial-gradient(1000px 700px at 50% 20%, #7a1014 0%, #24080a 70%); }
.tm-fs-top { width: 100%; display: flex; justify-content: space-between; align-items: center; }
.tm-fs-pill { font-size: 22px; font-weight: 600; padding: 10px 22px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); }
.tm-fs-exit { display: inline-flex; align-items: center; gap: 8px; padding: 12px 24px; border-radius: 999px; background: rgba(255, 255, 255, 0.16); color: #fff; font-size: var(--fs-3xl); font-weight: 600; cursor: pointer; }
.tm-fs-mid { flex: 1; display: flex; align-items: center; justify-content: center; width: 100%; }
.tm-fs-ring-box { position: relative; width: min(76vh, 82vw, 640px); aspect-ratio: 1 / 1; }
.tm-fs-svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.tm-fs-svg .dial-arc { stroke-width: 6; stroke: #64d2ff; }
.tm-fs-time-wrap { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.tm-fs-time { font-size: clamp(76px, 13vw, 150px); font-weight: 900; font-variant-numeric: tabular-nums; line-height: 1; letter-spacing: -0.02em; }
.tm-fs-time.long-t { font-size: clamp(64px, 11vw, 125px); }
.tm-fs.warn .tm-fs-time { color: #ff6961; animation: fsPulse 1s ease-in-out infinite; }
.tm-fs.done .tm-fs-time { color: #ff453a; }
@keyframes fsPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.6; transform: scale(1.05); } }
.tm-fs-state { margin-top: 22px; font-size: 26px; color: rgba(255, 255, 255, 0.78); font-weight: 600; }
.tm-fs-bottom { width: 100%; max-width: 900px; display: flex; flex-direction: column; align-items: center; gap: 20px; }
.tm-fs-presets { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
.tm-fs-chip { padding: 10px 22px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); color: #fff; font-size: 20px; font-weight: 600; cursor: pointer; border: 1.5px solid transparent; }
.tm-fs-chip.active { border-color: #64d2ff; background: rgba(100, 210, 255, 0.22); color: #64d2ff; }
.tm-fs-btns { display: grid; grid-template-columns: 1.5fr 1fr; gap: 18px; width: 100%; }
.tm-fs-btn { height: 82px; border-radius: 24px; background: rgba(255, 255, 255, 0.14); color: #fff; font-size: var(--fs-5xl); font-weight: 800; display: flex; align-items: center; justify-content: center; gap: 12px; cursor: pointer; }
.tm-fs-btn.primary { background: linear-gradient(180deg, #3aa5ff, #0a84ff); box-shadow: 0 16px 40px rgba(10, 132, 255, 0.4); }
.tm-fs-btn:disabled { opacity: 0.4; }
</style>
