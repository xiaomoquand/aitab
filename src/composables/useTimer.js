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

/* 浮层窗口（小黑头顶迷你计时）里把「响铃 / 系统通知」交给主窗口统一播报，避免两个窗口同时响两声 */
let silentFinishMode = false
export function configureTimer(opts = {}) {
  if (typeof opts.silentFinish === 'boolean') silentFinishMode = !!opts.silentFinish
}

const finishListeners = new Set()
export function onTimerFinish(fn) {
  finishListeners.add(fn)
  return () => finishListeners.delete(fn)
}

let ticker = null

/* ---------- 跨窗口同步（主窗口 ↔ 迷你计时浮层，同源 BroadcastChannel） ----------
   状态以快照广播：mode / running / runStartedAt / elapsedMs / countdownTotal / finishCount。
   收到远端快照时直接套用并重启本地走时器，不再回广播（避免来回乒乓）。 */
const TIMER_CHANNEL = 'aitab-timer-v1'
let channel = null
let applyingRemote = false

function snapshotState() {
  return {
    mode: mode.value,
    running: running.value,
    runStartedAt: runStartedAt.value,
    elapsedMs: elapsedMs.value,
    countdownTotal: countdownTotal.value,
    finishCount: finishCount.value,
  }
}

function broadcast() {
  if (applyingRemote || !channel) return
  try { channel.postMessage({ type: 'state', state: snapshotState() }) } catch {}
}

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

function runFinishEffects() {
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

function finishCountdown() {
  elapsedMs.value = countdownTotal.value * 1000
  running.value = false
  nowMs.value = Date.now()
  stopTicker()
  finishCount.value++
  if (!silentFinishMode) runFinishEffects()
  broadcast()
}

function applyRemote(s) {
  if (!s || typeof s !== 'object') return
  const nextMode = s.mode === 'countdown' ? 'countdown' : 'countup'
  const nextRunning = !!s.running
  const nextTotal = Math.max(0, Number(s.countdownTotal) || 0)
  const nextElapsed = Math.max(0, Number(s.elapsedMs) || 0)
  const nextStarted = Number(s.runStartedAt) || 0
  const nextFinish = Math.max(0, Number(s.finishCount) || 0)
  const remoteFinished = nextFinish > finishCount.value
  applyingRemote = true
  mode.value = nextMode
  countdownTotal.value = nextTotal
  elapsedMs.value = nextElapsed
  runStartedAt.value = nextStarted
  finishCount.value = nextFinish
  nowMs.value = Date.now()
  running.value = nextRunning
  if (nextRunning) startTicker()
  else stopTicker()
  applyingRemote = false
  // 另一个窗口先检测到倒计时结束：主窗口补播提醒（浮层窗口 silent，不重复响铃）
  if (remoteFinished && !silentFinishMode) runFinishEffects()
}

if (typeof BroadcastChannel !== 'undefined') {
  try {
    channel = new BroadcastChannel(TIMER_CHANNEL)
    channel.onmessage = (ev) => {
      const d = ev && ev.data
      if (!d || typeof d !== 'object') return
      if (d.type === 'state') applyRemote(d.state)
      else if (d.type === 'req') broadcast()
    }
    // 新窗口（如迷你计时浮层）挂载时索取当前状态
    try { channel.postMessage({ type: 'req' }) } catch {}
  } catch {
    channel = null
  }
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
  broadcast()
}

function pause() {
  if (!running.value) return
  nowMs.value = Date.now()
  elapsedMs.value += Math.max(0, nowMs.value - runStartedAt.value)
  running.value = false
  stopTicker()
  broadcast()
}

function reset() {
  running.value = false
  stopTicker()
  elapsedMs.value = 0
  runStartedAt.value = 0
  nowMs.value = Date.now()
  broadcast()
}

function setMode(m) {
  if (m === mode.value) return
  pause()
  mode.value = m
  elapsedMs.value = 0
  countdownTotal.value = 0
  nowMs.value = Date.now()
  broadcast()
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
  broadcast()
}

function startCountdown(totalSec) {
  setCountdown(totalSec)
  start()
}

function clearTimer() {
  reset()
  countdownTotal.value = 0
  broadcast()
}

/* 滑动数字 / 滚轮调整时间：sec 是「显示值」的目标秒数——
   倒计时 = 剩余时间（未开始即总时长；进行中保持已走时间不变、只改剩余），正计时 = 已走时间。
   返回实际生效的秒数（用于拖动累加时对齐）。 */
function setTimerSeconds(sec) {
  const target = Math.max(0, Math.round(Number(sec) || 0))
  const now = Date.now()
  if (mode.value === 'countdown') {
    if (running.value) {
      nowMs.value = now
      const elapsed = elapsedMs.value + Math.max(0, now - runStartedAt.value)
      if (target <= 0) {
        // 滑到 0 视为到点
        finishCountdown()
        return 0
      }
      countdownTotal.value = Math.ceil(elapsed / 1000) + target
    } else {
      countdownTotal.value = target
      elapsedMs.value = 0
      runStartedAt.value = 0
      nowMs.value = now
    }
  } else {
    elapsedMs.value = target * 1000
    nowMs.value = now
    if (running.value) runStartedAt.value = now
  }
  broadcast()
  return target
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
    setTimerSeconds,
    formatSeconds,
  }
}
