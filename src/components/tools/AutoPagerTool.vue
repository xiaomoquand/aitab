<template>
  <div class="ap-root">
    <!-- 使用方式 + 本地宏服务状态 -->
    <div class="card ap-top">
      <div class="ap-head">
        <div class="ap-head-title">
          <span class="ap-head-ico"><Icon name="mouse2" :size="15" color="var(--accent)" /></span>
          <div>
            <b>跟随当前窗口自动翻页</b>
            <span>不用先选窗口：点开始后弹出极简悬浮窗，切到要翻页的窗口（Word / WPS / 浏览器等）就按节拍向下滚动</span>
          </div>
        </div>
      </div>

      <div v-if="bridgeChecking" class="ap-bridge-check">
        <span class="ap-spinner" aria-hidden="true"></span>
        <span>正在连接本地宏服务…</span>
      </div>
      <div v-else-if="bridgeOk === false" class="ap-bridge-warn">
        <Icon name="exclamation-triangle" :size="15" color="var(--orange-text)" />
        <div>
          <b>未检测到本地宏服务</b>
          <span>浏览器不能直接控制外部软件，请在本地电脑通过 <code>npm start</code> 启动本项目后再打开此工具。</span>
        </div>
      </div>
      <p v-else class="ap-pip-note" :class="{ warn: !pipSupported }">
        <Icon :name="pipSupported ? 'pin-angle' : 'info'" :size="13" color="var(--ink-3)" />
        <span v-if="pipSupported">开始后会弹出置顶的极简悬浮窗（运行状态 + 停止按钮），可一直浮在文档上方。</span>
        <span v-else>当前浏览器不支持置顶悬浮窗（Chrome / Edge 116+ 支持），开始后留在本页控制即可。</span>
      </p>
    </div>

    <!-- 翻页设置 -->
    <div class="card ap-settings">
      <div class="ap-set-grid">
        <div class="ap-set-item">
          <label class="ap-set-label">翻页间隔</label>
          <div class="ap-stepper">
            <button type="button" class="ap-step-btn" aria-label="减少间隔" @click="bumpInterval(-1)">−</button>
            <input
              v-model.number="prefs.interval"
              type="number"
              class="ap-num"
              :min="prefs.unit === 'm' ? 0.1 : 1"
              :step="prefs.unit === 'm' ? 0.5 : 1"
              @change="normalizePrefs"
            />
            <button type="button" class="ap-step-btn" aria-label="增加间隔" @click="bumpInterval(1)">+</button>
            <select v-model="prefs.unit" class="ap-unit-select" aria-label="时间单位" @change="normalizePrefs">
              <option value="s">秒</option>
              <option value="m">分钟</option>
            </select>
          </div>
        </div>
        <div class="ap-set-item">
          <label class="ap-set-label">每次翻</label>
          <div class="ap-stepper">
            <button type="button" class="ap-step-btn" aria-label="减少行数" @click="bumpLines(-1)">−</button>
            <input v-model.number="prefs.lines" type="number" min="1" max="50" class="ap-num" @change="normalizePrefs" />
            <button type="button" class="ap-step-btn" aria-label="增加行数" @click="bumpLines(1)">+</button>
            <span class="ap-unit-text">行</span>
          </div>
        </div>
      </div>
      <p class="ap-summary">
        <Icon name="timer" :size="13" color="var(--accent)" />
        <span>{{ stepSummary }}</span>
        <span class="ap-sum-dot">·</span>
        <span>向当前焦点窗口发送向下滚动</span>
      </p>
      <p class="ap-wheel-note">
        按系统滚轮设置精确换算（每格约 {{ wheelLines }} 行）：行数调大滚得多、调小滚得少，立即生效
      </p>
    </div>

    <!-- 控制条 -->
    <div class="ap-controls">
      <button
        type="button"
        class="btn btn-ghost ap-ctrl"
        :disabled="!canStep || running || busyStep"
        @click="manualStep(-1)"
      >
        <Icon name="arrow-up" :size="14" /> 上一页
      </button>
      <button
        type="button"
        class="btn ap-main-btn"
        :class="running ? 'ap-stop-btn' : 'btn-primary'"
        :disabled="bridgeChecking || bridgeOk !== true || busyStep"
        @click="toggleRun"
      >
        <Icon :name="running ? 'stop-fill' : 'play-fill'" :size="15" />
        {{ running ? '停止翻页' : '开始翻页' }}
      </button>
      <button
        type="button"
        class="btn btn-ghost ap-ctrl"
        :disabled="!canStep || running || busyStep"
        @click="manualStep(1)"
      >
        下一页 <Icon name="arrow-down" :size="14" />
      </button>
    </div>

    <!-- 宏运行状态 -->
    <div class="ap-stage card" :class="{ running: running, waiting: running && waitingFocus, error: !!error }">
      <template v-if="running">
        <div class="ap-stage-top">
          <span class="ap-live">
            <span class="ap-live-dot" aria-hidden="true"></span>
            {{ waitingFocus ? '等待切换窗口' : '自动翻页中' }}
          </span>
          <span class="ap-stage-target" :title="targetLabel">{{ targetLabel || '尚未捕获窗口' }}</span>
        </div>
        <div class="ap-stage-main">
          <span class="ap-stage-ico"><Icon name="mouse2" :size="26" color="currentColor" /></span>
          <div class="ap-stage-info">
            <b v-if="waitingFocus">等待切到要翻页的窗口…</b>
            <b v-else>正在当前焦点窗口翻页</b>
            <span v-if="waitingFocus">切到 Word / WPS / 浏览器等任意窗口就会开始滚动；不必停在本工具页面。</span>
            <span v-else>下一次翻页：<em>{{ nextInSec }}</em> 秒后 · 已翻 {{ stepsDone }} 次</span>
          </div>
        </div>
        <div class="ap-stage-bar">
          <span class="ap-stage-fill" :style="{ width: stageProgress + '%' }" />
        </div>
        <p class="ap-stage-tip">
          <Icon name="lightning-charge" :size="12" color="currentColor" />
          宏运行在本地服务中，切到文档后浏览器在后台也不会停；点悬浮窗上的「停止」或本页按钮结束。
        </p>
      </template>
      <template v-else>
        <div class="ap-idle-head">
          <span class="ap-idle-ico"><Icon name="magic" :size="18" color="var(--ink)" /></span>
          <div>
            <b>外部翻页宏</b>
            <span>不导入、不解析文档，只向当前焦点窗口按节拍发送向下滚动</span>
          </div>
        </div>
        <ol class="ap-guide">
          <li><span class="ap-g-num">1</span>点「开始翻页」，会弹出一个极简悬浮窗（状态 + 停止）</li>
          <li><span class="ap-g-num">2</span>切到要翻页的窗口（Word / WPS / 浏览器等），不用选窗口</li>
          <li><span class="ap-g-num">3</span>宏就在当前焦点窗口自动向下翻；点悬浮窗上的「停止」结束</li>
        </ol>
        <p v-if="error" class="ap-error">
          <Icon name="exclamation-circle" :size="14" color="var(--accent-text)" />
          <span>{{ errorText }}</span>
        </p>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import Icon from '../Icon.vue'
import { useToast } from '../../composables/useToast.js'
import { playClick } from '../../services/sound.js'

const PREFS_KEY = 'aitab-autopager-v1'
const PIP_TITLE = '自动翻页 · 悬浮窗'

function loadPrefs() {
  const fallback = { interval: 5, unit: 's', lines: 3 }
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null')
    if (raw && typeof raw === 'object') {
      const unit = raw.unit === 'm' ? 'm' : 's'
      const interval = Number(raw.interval)
      const lines = Number(raw.lines)
      return {
        interval: Number.isFinite(interval) && interval > 0 ? interval : fallback.interval,
        unit,
        lines: Number.isFinite(lines) && lines > 0 ? Math.min(50, Math.round(lines)) : fallback.lines,
      }
    }
  } catch {}
  return fallback
}

const prefs = reactive(loadPrefs())
watch(
  prefs,
  (v) => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ interval: v.interval, unit: v.unit, lines: v.lines }))
    } catch {}
  },
  { deep: true },
)

const safeInterval = computed(() => {
  const raw = Number(prefs.interval)
  const min = prefs.unit === 'm' ? 0.1 : 1
  const max = prefs.unit === 'm' ? 120 : 7200
  const v = Number.isFinite(raw) && raw > 0 ? raw : min
  const clamped = Math.min(max, Math.max(min, v))
  return prefs.unit === 'm' ? Math.round(clamped * 10) / 10 : Math.round(clamped)
})
const safeLines = computed(() => {
  const raw = Number(prefs.lines)
  return Math.min(50, Math.max(1, Math.round(Number.isFinite(raw) ? raw : 3)))
})
const intervalMs = computed(() => Math.max(1000, Math.round(safeInterval.value * (prefs.unit === 'm' ? 60000 : 1000))))
const fmtNum = (n) => String(Math.round(n * 10) / 10)
const stepSummary = computed(() => {
  const unit = prefs.unit === 'm' ? '分钟' : '秒'
  return `每 ${fmtNum(safeInterval.value)} ${unit}翻 ${safeLines.value} 行`
})

function normalizePrefs() {
  const min = prefs.unit === 'm' ? 0.1 : 1
  const raw = Number(prefs.interval)
  const v = Number.isFinite(raw) && raw > 0 ? raw : min
  const clamped = Math.min(prefs.unit === 'm' ? 120 : 7200, Math.max(min, v))
  prefs.interval = prefs.unit === 'm' ? Math.round(clamped * 10) / 10 : Math.round(clamped)
  prefs.lines = safeLines.value
}
function bumpInterval(dir) {
  const step = prefs.unit === 'm' ? 0.5 : 1
  prefs.interval = Math.max(
    prefs.unit === 'm' ? 0.1 : 1,
    (Number.isFinite(Number(prefs.interval)) ? Number(prefs.interval) : 0) + dir * step,
  )
  normalizePrefs()
}
function bumpLines(dir) {
  prefs.lines = Math.min(50, Math.max(1, (Number.isFinite(Number(prefs.lines)) ? Number(prefs.lines) : 3) + dir))
}

const { toast } = useToast()
const bridgeChecking = ref(true)
const bridgeOk = ref(null)
const wheelLines = ref(3)
const busyStep = ref(false)
const pipSupported = typeof window !== 'undefined' && 'documentPictureInPicture' in window

/* 本地宏服务状态（跟随模式：不选窗口，状态里记录最近一次焦点窗口） */
const status = reactive({
  running: false,
  hwnd: 0,
  title: '',
  proc: '',
  intervalMs: 5000,
  lines: 3,
  steps: 0,
  startedAt: 0,
  lastStepAt: 0,
  waitingFocus: false,
  error: '',
})
const running = computed(() => status.running)
const waitingFocus = computed(() => status.waitingFocus)
const stepsDone = computed(() => status.steps || 0)
const error = computed(() => (status.running ? '' : status.error))
const targetLabel = computed(() => {
  const proc = status.proc || ''
  const title = status.title || ''
  return proc ? `${proc} · ${title}` : title
})
const canStep = computed(() => bridgeOk.value === true && !!status.hwnd)
const errorText = computed(() => {
  const code = String(error.value || '')
  if (code.includes('window-closed')) return '正在翻页的窗口已关闭，请重新点「开始翻页」。'
  if (code.includes('focus-failed')) return '无法切换到要翻页的窗口，请先手动点一下该窗口后重试。'
  if (code.includes('powershell-failed')) return '无法启动本地翻页宏，请确认系统允许运行 PowerShell。'
  return '宏执行出错：' + (code || '未知错误')
})

/* 本地倒计时（服务端计时，前端只负责展示） */
const nowTick = ref(Date.now())
let uiTimer = null
const nextInSec = computed(() => {
  if (!running.value) return 0
  const base = status.lastStepAt || status.startedAt || nowTick.value
  const remain = base + (status.intervalMs || intervalMs.value) - nowTick.value
  return Math.max(0, Math.ceil(remain / 1000))
})
const stageProgress = computed(() => {
  if (!running.value) return 0
  const base = status.lastStepAt || status.startedAt || nowTick.value
  const total = status.intervalMs || intervalMs.value || 1
  const elapsed = Math.min(total, Math.max(0, nowTick.value - base))
  return Math.round((elapsed / total) * 100)
})

function applyState(s) {
  if (!s || typeof s !== 'object') return
  if (Number(s.wheelLines) > 0) wheelLines.value = Number(s.wheelLines)
  status.running = !!s.running
  status.hwnd = Number(s.hwnd) || 0
  status.title = s.title || ''
  status.proc = s.proc || ''
  status.intervalMs = Number(s.intervalMs) || 5000
  status.lines = Number(s.lines) || 3
  status.steps = Number(s.steps) || 0
  status.startedAt = Number(s.startedAt) || 0
  status.lastStepAt = Number(s.lastStepAt) || 0
  status.waitingFocus = !!s.waitingFocus
  status.error = s.error || ''
}

async function checkBridge() {
  bridgeChecking.value = true
  try {
    const res = await fetch('/__autopager/status', { headers: { Accept: 'application/json' } })
    const ct = res.headers.get('content-type') || ''
    if (!res.ok || !ct.includes('application/json')) throw new Error('bridge-unavailable')
    const data = await res.json()
    if (!data || !data.ok || !data.state) throw new Error('bad-payload')
    bridgeOk.value = data.bridge === true || data.state.bridge === true
    applyState(data.state)
  } catch {
    bridgeOk.value = false
  } finally {
    bridgeChecking.value = false
  }
}

let pollTimer = null
let polling = false
async function pollStatus() {
  if (polling) return
  polling = true
  try {
    const res = await fetch('/__autopager/status', { headers: { Accept: 'application/json' } })
    if (res.ok) {
      const data = await res.json()
      if (data && data.ok && data.state) applyState(data.state)
    }
  } catch {}
  finally {
    polling = false
  }
}

async function postJson(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  })
  let data = null
  try { data = await res.json() } catch {}
  return { ok: res.ok && data?.ok !== false, data, status: res.status }
}

/* ---------- 极简悬浮窗（Document Picture-in-Picture，置顶浮在文档上） ---------- */
let pipWin = null
let pipTimer = null

const PIP_HTML = `
  <style>
    :root { color-scheme: dark; }
    html, body { margin: 0; height: 100%; overflow: hidden; }
    body { font-family: 'HarmonyOS Sans', 'HarmonyOS Sans SC', system-ui, 'Microsoft YaHei', sans-serif; background: #141413; color: #f5f4f1; user-select: none; }
    .bar { height: 100vh; display: flex; align-items: center; gap: 10px; padding: 0 10px 0 13px; box-sizing: border-box; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #e5484d; flex: none; }
    .bar.idle .dot { background: #5a5854; }
    .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .t1 { font-size: 14px; font-weight: 700; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
    .t2 { font-size: 11px; font-weight: 500; line-height: 1.2; color: #a8a6a0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
    .stop { flex: none; height: 30px; padding: 0 13px; border: 0; border-radius: 999px; background: #e5484d; color: #fbfaf8; font-family: inherit; font-size: 12px; font-weight: 700; line-height: 1; cursor: pointer; }
    .stop:active { transform: scale(0.97); }
  </style>
  <div class="bar" id="bar">
    <span class="dot"></span>
    <div class="txt">
      <div class="t1" id="t1">自动翻页中</div>
      <div class="t2" id="t2">每 5 秒 · 3 行 · 已翻 0 次</div>
    </div>
    <button class="stop" id="stop" type="button">停止</button>
  </div>
`

function renderPagerPip() {
  if (!pipWin || pipWin.closed) return
  const d = pipWin.document
  const t1 = d.getElementById('t1')
  const t2 = d.getElementById('t2')
  const bar = d.getElementById('bar')
  if (!t1 || !t2 || !bar) return
  if (status.running) {
    bar.classList.remove('idle')
    t1.textContent = waitingFocus.value ? '等待切到要翻页的窗口…' : '自动翻页中'
    const ms = status.intervalMs || intervalMs.value
    const iv = ms >= 60000 ? fmtNum(ms / 60000) + ' 分钟' : fmtNum(ms / 1000) + ' 秒'
    t2.textContent = `每 ${iv} · ${status.lines || safeLines.value} 行 · 已翻 ${status.steps || 0} 次`
  } else {
    bar.classList.add('idle')
    t1.textContent = '已停止'
    t2.textContent = '可关闭此悬浮窗'
  }
}

function closePagerPip() {
  if (pipTimer) {
    clearInterval(pipTimer)
    pipTimer = null
  }
  const w = pipWin
  pipWin = null
  if (w && !w.closed) {
    try { w.close() } catch {}
  }
}

function openPagerPip() {
  if (!pipSupported) return
  if (pipWin && !pipWin.closed) {
    try { pipWin.focus() } catch {}
    renderPagerPip()
    return
  }
  window.documentPictureInPicture
    .requestWindow({ width: 300, height: 64 })
    .then((win) => {
      pipWin = win
      try { win.document.title = PIP_TITLE } catch {}
      try { win.document.documentElement.lang = 'zh-CN' } catch {}
      win.document.body.innerHTML = PIP_HTML
      win.document.getElementById('stop')?.addEventListener('click', () => { stopFromPip() })
      win.addEventListener('pagehide', () => {
        // 用户点了悬浮窗自带的 ×：只在这里停止宏（主动关闭时 pipWin 已被清空，不会走到这）
        if (pipWin !== win) return
        pipWin = null
        if (pipTimer) {
          clearInterval(pipTimer)
          pipTimer = null
        }
        if (status.running) {
          stopMacro().then(() => toast('悬浮窗已关闭，已停止翻页', 'info', 2200))
        }
      })
      if (pipTimer) clearInterval(pipTimer)
      pipTimer = setInterval(renderPagerPip, 250)
      renderPagerPip()
    })
    .catch(() => {
      toast('悬浮窗没能打开（可能被浏览器拦截），留在本页也能正常运行', 'info', 3600)
    })
}

async function stopFromPip() {
  await stopMacro()
  toast('已停止翻页', 'info', 1800)
}

/* ---------- 宏控制 ---------- */
async function startMacro() {
  if (bridgeOk.value !== true) {
    toast('未连接本地宏服务，请确认通过 npm start 启动本地预览', 'error', 3200)
    return
  }
  const { ok } = await postJson('/__autopager/start', { intervalMs: intervalMs.value, lines: safeLines.value })
  if (!ok) {
    toast('启动自动翻页失败，请稍后重试', 'error', 3200)
    return
  }
  await pollStatus()
  openPagerPip()
  toast(`已开始：每 ${fmtNum(safeInterval.value)} ${prefs.unit === 'm' ? '分钟' : '秒'}翻 ${safeLines.value} 行，切到要翻页的窗口即可`, 'success', 2800)
}

async function stopMacro() {
  const { data } = await postJson('/__autopager/stop', {})
  if (data?.state) applyState(data.state)
  else {
    status.running = false
    status.waitingFocus = false
  }
  closePagerPip()
}

async function toggleRun() {
  playClick()
  if (busyStep.value) return
  if (running.value) {
    await stopMacro()
    toast('已停止自动翻页', 'info', 2000)
    return
  }
  await startMacro()
}

async function manualStep(direction) {
  playClick()
  if (!canStep.value || busyStep.value) return
  busyStep.value = true
  try {
    const { ok, data } = await postJson('/__autopager/step', {
      hwnd: status.hwnd,
      lines: safeLines.value,
      direction,
    })
    if (!ok) {
      const code = data?.error || ''
      if (code === 'focus-failed') toast('无法切换到目标窗口，请先手动点一下该窗口', 'info', 3200)
      else if (code === 'window-closed') toast('上次翻页的窗口已关闭，请重新开始翻页', 'info', 3200)
      else if (code === 'no-target') toast('还没有可翻页的窗口：先点「开始翻页」并在要翻的窗口里停留一下', 'info', 3400)
      else toast('翻页操作失败，请重试', 'error', 3200)
    }
  } finally {
    busyStep.value = false
  }
}

onMounted(async () => {
  await checkBridge()
  await pollStatus()
  pollTimer = setInterval(pollStatus, 800)
  uiTimer = setInterval(() => (nowTick.value = Date.now()), 180)
  window.addEventListener('focus', pollStatus)
  window.addEventListener('pagehide', onPageHide)
})

function onPageHide() {
  // 页面关闭时停止宏，避免外部软件里失控持续翻页
  try {
    fetch('/__autopager/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      keepalive: true,
    })
  } catch {}
}

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
  if (uiTimer) clearInterval(uiTimer)
  if (restartTimer) clearTimeout(restartTimer)
  window.removeEventListener('focus', pollStatus)
  window.removeEventListener('pagehide', onPageHide)
  closePagerPip()
  // 离开本工具时停止宏，避免在外部软件里失控持续翻页
  try {
    fetch('/__autopager/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      keepalive: true,
    })
  } catch {}
})

/* 运行中调节间隔 / 行数：防抖后用新参数重启宏，立即生效 */
let restartTimer = null
watch([safeInterval, safeLines], () => {
  if (!running.value || bridgeOk.value !== true) return
  if (restartTimer) clearTimeout(restartTimer)
  restartTimer = setTimeout(async () => {
    restartTimer = null
    if (!running.value || bridgeOk.value !== true) return
    await postJson('/__autopager/start', { intervalMs: intervalMs.value, lines: safeLines.value })
    pollStatus()
  }, 400)
})

watch(
  () => prefs.unit,
  () => normalizePrefs(),
)
</script>

<style scoped>
.ap-root { display: flex; flex-direction: column; gap: var(--g3); padding-bottom: var(--g2); }

/* 说明卡 */
.ap-top { padding: var(--g4); }
.ap-head { display: flex; align-items: center; justify-content: space-between; gap: var(--g3); }
.ap-head-title { display: flex; align-items: center; gap: var(--g3); min-width: 0; }
.ap-head-ico {
  width: 32px; height: 32px; border-radius: var(--r-md); flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--accent-soft);
}
.ap-head-title b { display: block; font-size: var(--t-body); line-height: var(--lh-body); font-weight: var(--fw-semibold); color: var(--text-1); }
.ap-head-title span { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3); margin-top: var(--gh); }
.ap-pip-note {
  display: flex; align-items: flex-start; gap: var(--g1);
  margin: var(--g3) 0 0; font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3);
}
.ap-pip-note.warn { color: var(--orange-text); }

.ap-bridge-check { display: flex; align-items: center; gap: var(--g2); margin-top: var(--g3); font-size: var(--t-footnote); color: var(--text-3); }
.ap-spinner {
  width: 15px; height: 15px; border-radius: 50%; flex: none;
  border: 2px solid color-mix(in srgb, var(--accent) 25%, transparent);
  border-top-color: var(--accent);
  animation: ap-spin 0.8s linear infinite;
}
.ap-bridge-warn {
  display: flex; align-items: flex-start; gap: var(--g2);
  margin-top: var(--g3); padding: var(--g3); border-radius: var(--r-xl);
  background: color-mix(in oklch, var(--orange) 14%, var(--paper)); border: 1px solid color-mix(in oklch, var(--orange) 42%, var(--paper));
}
.ap-bridge-warn b { display: block; font-size: var(--t-footnote); color: var(--text-1); margin-bottom: var(--gh); }
.ap-bridge-warn span { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2); }
.ap-bridge-warn code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--t-caption); padding: 0 var(--g1); border-radius: var(--r-xs); background: var(--fill-1); }

/* 设置 */
.ap-settings { padding: var(--g4) var(--g4) var(--g3); }
.ap-set-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--g3); }
.ap-set-item { min-width: 0; }
.ap-set-label { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); font-weight: var(--fw-semibold); color: var(--text-3); margin-bottom: var(--g2); }
.ap-stepper { display: flex; align-items: center; gap: var(--g1); }
.ap-step-btn {
  position: relative;
  width: var(--ctl-sm); height: var(--ctl-md); flex: none; border-radius: var(--r-md);
  background: var(--fill-1); color: var(--text-1);
  font-size: var(--t-title3); font-weight: var(--fw-bold); line-height: 1; cursor: pointer;
  border: 1px solid transparent;
}
/* 触控热区：视觉 28×32 → 可点区域 36×36（≈屏幕 44px） */
.ap-step-btn::after {
  content: '';
  position: absolute;
  inset: -4px -4px -2px;
}
.ap-step-btn:hover { border-color: color-mix(in srgb, var(--accent) 35%, transparent); color: var(--accent); }
.ap-step-btn:active { transform: scale(var(--press-scale)); }
.ap-num {
  width: 56px; height: var(--ctl-md); padding: 0 var(--g1); text-align: center;
  border-radius: var(--r-md); border: 1px solid var(--line); background: var(--surface);
  color: var(--text-1); font: 700 var(--t-body)/1 var(--font-sans);
  outline: none;
  -moz-appearance: textfield;
}
.ap-num::-webkit-outer-spin-button,
.ap-num::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.ap-num:focus { border-color: var(--accent); }
.ap-unit-select {
  height: var(--ctl-md); padding: 0 var(--g2); border-radius: var(--r-md);
  border: 1px solid var(--rule); background: var(--paper);
  color: var(--ink); font: 600 var(--t-footnote)/1 var(--font-sans); cursor: pointer; outline: none;
}
.ap-unit-text { font-size: var(--t-footnote); font-weight: var(--fw-medium); color: var(--text-2); margin-left: var(--gh); }
.ap-summary {
  display: flex; align-items: center; flex-wrap: wrap; gap: var(--g1);
  margin-top: var(--g3); font-size: var(--t-footnote); color: var(--text-2); line-height: var(--lh-footnote);
}
.ap-sum-dot { color: var(--text-3); }
.ap-wheel-note { margin-top: var(--g1); font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3); }

/* 控制条 */
.ap-controls { display: flex; align-items: center; flex-wrap: wrap; gap: var(--g2); }
.ap-controls .btn { height: var(--ctl-lg); padding: 0 var(--g3); font-size: var(--t-footnote); border-radius: var(--r-pill); }
.ap-main-btn { flex: 1; min-width: 124px; justify-content: center; }
.ap-stop-btn {
  background: var(--ink);
  color: var(--paper);
  box-shadow: none;
}

/* 状态舞台 */
.ap-stage { padding: var(--g4) var(--g4) var(--g3); transition: border-color var(--dur-3) ease, background var(--dur-3) ease; }
.ap-stage.running {
  color: var(--paper);
  border-color: var(--ink);
  background: var(--ink);
}
.ap-stage.running.waiting { background: var(--paper-3); color: var(--ink); border-color: var(--rule-strong); }
.ap-stage.running.error { background: var(--accent-soft); color: var(--accent-text); border-color: var(--accent); }

.ap-stage-top { display: flex; align-items: center; justify-content: space-between; gap: var(--g3); font-size: var(--t-footnote); }
.ap-live { display: inline-flex; align-items: center; gap: var(--gap-icon); font-weight: var(--fw-semibold); }
.ap-live-dot {
  width: 7px; height: 7px; border-radius: 50%; background: currentColor;
  animation: ap-pulse 1.3s ease-in-out infinite;
}
@keyframes ap-pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
.ap-stage-target { opacity: 0.86; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 58%; }

.ap-stage-main { display: flex; align-items: center; gap: var(--g3); margin: var(--g3) 0; }
.ap-stage-ico {
  width: 48px; height: 48px; border-radius: var(--r-2xl); flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in oklch, currentColor 14%, transparent);
}
.ap-stage-info { min-width: 0; }
.ap-stage-info b { display: block; font-size: var(--t-title3); line-height: var(--lh-title3); font-weight: var(--fw-semibold); margin-bottom: var(--gh); }
.ap-stage-info span { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); opacity: 0.9; }
.ap-stage-info em { font-style: normal; font-weight: var(--fw-bold); font-size: var(--t-callout); font-variant-numeric: tabular-nums; }
.ap-stage-bar { height: 6px; border-radius: var(--r-pill); overflow: hidden; background: color-mix(in oklch, currentColor 22%, transparent); margin-bottom: var(--g2); }
.ap-stage-fill { display: block; height: 100%; border-radius: inherit; background: currentColor; transition: width var(--dur-2) linear; }
.ap-stage-tip { display: flex; align-items: flex-start; gap: var(--g1); font-size: var(--t-footnote); line-height: var(--lh-footnote); opacity: 0.84; }

.ap-idle-head { display: flex; align-items: center; gap: var(--g3); margin-bottom: var(--g3); }
.ap-idle-ico {
  width: 32px; height: 32px; border-radius: var(--r-md); flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--ink);
  color: var(--paper);
}
.ap-idle-head b { display: block; font-size: var(--t-body); line-height: var(--lh-body); font-weight: var(--fw-semibold); color: var(--text-1); }
.ap-idle-head span { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3); margin-top: var(--gh); }
.ap-guide { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--g2); }
.ap-guide li { display: flex; align-items: flex-start; gap: var(--g2); font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2); }
.ap-g-num {
  width: 18px; height: 18px; border-radius: var(--r-sm); flex: none; margin-top: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--fill-1); color: var(--text-2); font-size: var(--t-caption); font-weight: var(--fw-bold);
}
.ap-error {
  display: flex; align-items: flex-start; gap: var(--gap-icon); margin-top: var(--g3);
  padding: var(--g2) var(--g3); border-radius: var(--r-xl); background: var(--accent-soft);
  font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--accent-text);
}

@keyframes ap-spin { to { transform: rotate(360deg); } }
@media (max-width: 520px) {
  .ap-set-grid { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .ap-live-dot, .ap-spinner, .spinning { animation: none; }
}
</style>
