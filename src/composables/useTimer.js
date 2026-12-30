import { ref, computed } from 'vue'
import { useToast } from './useToast.js'
import { useSettings } from './useSettings.js'
import { playChime } from '../services/sound.js'

const { toast } = useToast()
const { settings } = useSettings()

/* 全局单例计时器状态：离开工具箱 / 切换页面后仍在后台走时 */
const mode = ref('countup')
const running = ref(false)
const nowMs = ref(Date.now())
const runStartedAt = ref(0)
const elapsedMs = ref(0)
const countdownTotal = ref(0)
const finishCount = ref(0)

const finishListeners = new Set()
export function onTimerFinish(fn) {
  finishListeners.add(fn)
  return () => finishListeners.delete(fn)
}

let ticker = null

const totalElapsedMs = computed(
  () => elapsedMs.value + (running.value ? Math.max(0, nowMs.value - runStartedAt.value) : 0),
)
const elapsedSec = computed(() => Math.floor(totalElapsedMs.value / 1000))
const remainingSec = computed(() => Math.max(0, countdownTotal.value - elapsedSec.value))
const countdownSet = computed(() => countdownTotal.value > 0)
const finished = computed(
  () => mode.value === 'countdown' && countdownTotal.value > 0 && remainingSec.value === 0,
)
const active = computed(() =>
  mode.value === 'countdown'
    ? countdownTotal.value > 0
    : elapsedSec.value > 0 || running.value,
)

function stopTicker() {
  if (ticker) {
    clearInterval(ticker)
    ticker = null
  }
}

function finishCountdown() {
  elapsedMs.value = countdownTotal.value * 1000
  running.value = false
  nowMs.value = Date.now()
  stopTicker()
  finishCount.value++
  playChime(3)
  toast('⏰ 时间到！', 'error', 5000)
  if (settings.general.notify && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification('课堂计时器：时间到！', { body: '倒计时已结束，可以开始下一个课堂环节了。', icon: '/favicon.svg' })
    } catch {}
  }
  finishListeners.forEach((fn) => {
    try { fn() } catch (e) { console.error(e) }
  })
}

function startTicker() {
  if (ticker) return
  ticker = setInterval(() => {
    nowMs.value = Date.now()
    if (!running.value) {
      stopTicker()
      return
    }
    if (mode.value === 'countdown' && countdownTotal.value > 0) {
      const spent = elapsedMs.value + (nowMs.value - runStartedAt.value)
      if (spent >= countdownTotal.value * 1000) finishCountdown()
    }
  }, 200)
}

function start() {
  if (running.value) return
  if (mode.value === 'countdown') {
    if (!countdownSet.value || remainingSec.value <= 0) return
  }
  runStartedAt.value = Date.now()
  nowMs.value = Date.now()
  running.value = true
  startTicker()
}

function pause() {
  if (!running.value) return
  nowMs.value = Date.now()
  elapsedMs.value += Math.max(0, nowMs.value - runStartedAt.value)
  running.value = false
  stopTicker()
}

function reset() {
  running.value = false
  stopTicker()
  elapsedMs.value = 0
  runStartedAt.value = 0
  nowMs.value = Date.now()
}

function setMode(m) {
  if (m === mode.value) return
  pause()
  mode.value = m
  elapsedMs.value = 0
  countdownTotal.value = 0
  nowMs.value = Date.now()
}

function setCountdown(totalSec) {
  const total = Math.round(totalSec)
  if (total <= 0) return
  pause()
  mode.value = 'countdown'
  countdownTotal.value = total
  elapsedMs.value = 0
  runStartedAt.value = 0
  nowMs.value = Date.now()
}

function startCountdown(totalSec) {
  setCountdown(totalSec)
  start()
}

function clearTimer() {
  reset()
  countdownTotal.value = 0
}

export function formatSeconds(sec) {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rs = s % 60
  const p = (n) => String(n).padStart(2, '0')
  return h > 0 ? `${p(h)}:${p(m)}:${p(rs)}` : `${p(m)}:${p(rs)}`
}

export function useTimer() {
  return {
    mode,
    running,
    countdownTotal,
    countdownSet,
    elapsedSec,
    remainingSec,
    finished,
    active,
    finishCount,
    start,
    pause,
    reset,
    setMode,
    setCountdown,
    startCountdown,
    clearTimer,
    formatSeconds,
  }
}
