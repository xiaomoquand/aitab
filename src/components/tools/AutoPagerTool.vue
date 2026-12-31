<template>
  <div class="ap-root">
    <!-- 目标窗口 -->
    <div class="card ap-top">
      <div class="ap-head">
        <div class="ap-head-title">
          <span class="ap-head-ico"><Icon name="window" :size="15" color="var(--accent)" /></span>
          <div>
            <b>目标窗口</b>
            <span>选择要控制的外部软件窗口（Word / WPS 等）</span>
          </div>
        </div>
        <button
          type="button"
          class="ap-refresh"
          :disabled="refreshing || running"
          :title="running ? '宏运行中无法刷新窗口列表' : '刷新窗口列表'"
          @click="loadWindows(true)"
        >
          <Icon name="refresh" :size="14" :class="{ spinning: refreshing }" />
          <span>{{ refreshing ? '刷新中' : '刷新' }}</span>
        </button>
      </div>

      <div v-if="bridgeChecking" class="ap-bridge-check">
        <span class="ap-spinner" aria-hidden="true"></span>
        <span>正在连接本地宏服务…</span>
      </div>
      <div v-else-if="bridgeOk === false" class="ap-bridge-warn">
        <Icon name="exclamation-triangle" :size="15" color="#ff9f0a" />
        <div>
          <b>未检测到本地宏服务</b>
          <span>浏览器不能直接控制外部软件，请在本地电脑通过 <code>npm start</code> 启动本项目后再打开此工具。</span>
        </div>
      </div>
      <template v-else>
        <div class="ap-win-row">
          <select v-model="selectedHwnd" class="ap-win-select" :disabled="running || refreshing" @change="onTargetChange">
            <option :value="null" disabled>请选择一个外部软件窗口…</option>
            <option v-for="w in windows" :key="w.hwnd" :value="w.hwnd">{{ w.proc }} · {{ w.title }}</option>
          </select>
        </div>
        <p v-if="selectedWin" class="ap-win-meta">
          <Icon name="check-circle" :size="13" color="var(--green)" />
          <span>将控制 <b>{{ selectedWin.proc }}</b>：{{ selectedWin.title }}</span>
        </p>
        <p v-else class="ap-win-meta muted">
          <Icon name="info" :size="13" color="var(--text-3)" />
          <span>没有找到目标窗口？请先在外部打开 Word / WPS 文档，再点右上角「刷新」。</span>
        </p>
      </template>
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
        <span>向目标窗口发送向下滚动</span>
      </p>
      <p class="ap-wheel-note">
        系统鼠标滚轮：每格约 {{ wheelLines }} 行 · 翻页按整格发送（至少 1 格）
      </p>
    </div>

    <!-- 控制条 -->
    <div class="ap-controls">
      <button
        type="button"
        class="btn btn-ghost ap-ctrl"
        :disabled="!canControl || running || busyStep"
        @click="manualStep(-1)"
      >
        <Icon name="arrow-up" :size="14" /> 上一页
      </button>
      <button type="button" class="btn ap-main-btn" :class="running ? 'ap-stop-btn' : 'btn-primary'" :disabled="!canControl || busyStep" @click="toggleRun">
        <Icon :name="running ? 'stop-fill' : 'play-fill'" :size="15" />
        {{ running ? '停止翻页' : '开始翻页' }}
      </button>
      <button
        type="button"
        class="btn btn-ghost ap-ctrl"
        :disabled="!canControl || running || busyStep"
        @click="manualStep(1)"
      >
        下一页 <Icon name="arrow-down" :size="14" />
      </button>
    </div>

    <!-- 宏运行状态 -->
    <div class="ap-stage card" :class="{ running: running, waiting: running && waitingFocus, error: !!error }">
      <template v-if="running">
        <div class="ap-stage-top">
          <span class="ap-live"><span class="ap-live-dot" aria-hidden="true"></span> 外部宏运行中</span>
          <span class="ap-stage-target" :title="targetLabel">{{ targetLabel }}</span>
        </div>
        <div class="ap-stage-main">
          <span class="ap-stage-ico"><Icon name="mouse2" :size="26" color="#fff" /></span>
          <div class="ap-stage-info">
            <b v-if="waitingFocus">目标窗口不在前台 · 已暂停发送</b>
            <b v-else>自动翻页中</b>
            <span v-if="waitingFocus">切回 Word / WPS 窗口后会自动继续；切回浏览器即可安全点击「停止翻页」。</span>
            <span v-else>下一次翻页：<em>{{ nextInSec }}</em> 秒后 · 已翻 {{ stepsDone }} 次</span>
          </div>
        </div>
        <div class="ap-stage-bar">
          <span class="ap-stage-fill" :style="{ width: stageProgress + '%' }" />
        </div>
        <p class="ap-stage-tip">
          <Icon name="lightning-charge" :size="12" color="currentColor" />
          宏运行在本地服务中，浏览器切到后台也不会停；切回本页点击「停止翻页」结束。
        </p>
      </template>
      <template v-else>
        <div class="ap-idle-head">
          <span class="ap-idle-ico"><Icon name="magic" :size="18" color="var(--accent)" /></span>
          <div>
            <b>外部翻页宏</b>
            <span>不导入、不解析文档，只在外部软件里按节拍滚动</span>
          </div>
        </div>
        <ol class="ap-guide">
          <li><span class="ap-g-num">1</span>在外部打开 Word / WPS 文档，并在上方选中它的窗口</li>
          <li><span class="ap-g-num">2</span>设定每一次翻页的间隔（秒 / 分钟）与行数</li>
          <li><span class="ap-g-num">3</span>点击「开始翻页」，程序会切到该窗口自动向下翻页</li>
        </ol>
        <p v-if="error" class="ap-error">
          <Icon name="exclamation-circle" :size="14" color="#ff453a" />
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

function loadPrefs() {
  const fallback = { interval: 5, unit: 's', lines: 3, targetProc: '', targetTitle: '' }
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
        targetProc: typeof raw.targetProc === 'string' ? raw.targetProc : '',
        targetTitle: typeof raw.targetTitle === 'string' ? raw.targetTitle : '',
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
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ interval: v.interval, unit: v.unit, lines: v.lines, targetProc: v.targetProc, targetTitle: v.targetTitle }),
      )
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
const refreshing = ref(false)
const windows = ref([])
const wheelLines = ref(3)
const selectedHwnd = ref(null)
const busyStep = ref(false)

const selectedWin = computed(() => windows.value.find((w) => w.hwnd === selectedHwnd.value) || null)
const canControl = computed(() => bridgeOk.value === true && !!selectedHwnd.value)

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
  focused: false,
  error: '',
})
const running = computed(() => status.running)
const waitingFocus = computed(() => status.waitingFocus)
const stepsDone = computed(() => status.steps || 0)
const error = computed(() => (status.running ? '' : status.error))
const targetLabel = computed(() => {
  const proc = status.proc || selectedWin.value?.proc || ''
  const title = status.title || selectedWin.value?.title || ''
  return proc ? `${proc} · ${title}` : title
})
const errorText = computed(() => {
  const code = String(error.value || '')
  if (code.includes('window-closed')) return '目标窗口已关闭，请重新打开文档并刷新窗口列表。'
  if (code.includes('focus-failed')) return '无法切换到目标窗口，请先手动点击一次 Word 窗口后重试。'
  if (code.includes('bad-hwnd')) return '目标窗口无效，请刷新窗口列表后重新选择。'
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
  status.focused = !!s.focused
  status.error = s.error || ''
}

function isWordLike(w) {
  const p = String(w.proc || '').toLowerCase()
  const t = String(w.title || '').toLowerCase()
  return (
    p === 'winword' || p === 'wps' || p === 'wpsoffice' || p === 'wpspdf' || p === 'wpp' ||
    t.includes('word') || t.includes('wps') || t.includes('文档') || t.endsWith('.docx') || t.endsWith('.doc') || t.endsWith('.pdf')
  )
}

function pickTarget(list) {
  if (!list.length) return null
  if (selectedHwnd.value && list.some((w) => w.hwnd === selectedHwnd.value)) return selectedHwnd.value
  if (prefs.targetProc || prefs.targetTitle) {
    const remembered = list.find((w) => w.proc === prefs.targetProc && w.title === prefs.targetTitle)
    if (remembered) return remembered.hwnd
    const sameProc = list.find((w) => w.proc === prefs.targetProc)
    if (sameProc) return sameProc.hwnd
  }
  const word = list.find(isWordLike)
  return word ? word.hwnd : null
}

async function loadWindows(manual = false) {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const res = await fetch('/__autopager/windows', { headers: { Accept: 'application/json' } })
    const ct = res.headers.get('content-type') || ''
    if (!res.ok || !ct.includes('application/json')) throw new Error('bridge-unavailable')
    const data = await res.json()
    if (!data || !Array.isArray(data.windows)) throw new Error('bad-payload')
    const sorted = [...data.windows].sort((a, b) => {
      const aw = isWordLike(a) ? 0 : 1
      const bw = isWordLike(b) ? 0 : 1
      if (aw !== bw) return aw - bw
      return String(a.proc).localeCompare(String(b.proc)) || String(a.title).localeCompare(String(b.title))
    })
    windows.value = sorted
    wheelLines.value = Math.max(1, Number(data.wheelLines) || 3)
    bridgeOk.value = true
    const next = pickTarget(sorted)
    if (next !== null) selectedHwnd.value = next
    else if (selectedHwnd.value && !sorted.some((w) => w.hwnd === selectedHwnd.value)) selectedHwnd.value = null
    if (manual) {
      toast(sorted.length ? `已刷新，共 ${sorted.length} 个可见窗口` : '当前没有可见的外部窗口', 'info', 2200)
    }
  } catch {
    bridgeOk.value = false
    windows.value = []
    if (manual) toast('未连接本地宏服务，请确认通过 npm start 启动本地预览', 'error', 3600)
  } finally {
    refreshing.value = false
    bridgeChecking.value = false
  }
  const sel = selectedWin.value
  if (sel && (sel.proc !== prefs.targetProc || sel.title !== prefs.targetTitle)) {
    prefs.targetProc = sel.proc
    prefs.targetTitle = sel.title
  }
}

function onTargetChange() {
  const sel = selectedWin.value
  if (sel) {
    prefs.targetProc = sel.proc
    prefs.targetTitle = sel.title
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

async function startMacro() {
  const win = selectedWin.value
  if (!win) {
    toast('请先选择一个外部软件窗口', 'info', 2600)
    return
  }
  const { ok, data } = await postJson('/__autopager/start', {
    hwnd: win.hwnd,
    title: win.title,
    proc: win.proc,
    intervalMs: intervalMs.value,
    lines: safeLines.value,
  })
  if (!ok) {
    const errCode = data?.error || ''
    toast(errCode === 'bad-hwnd' ? '目标窗口无效，请刷新后重新选择' : '启动外部翻页宏失败', 'error', 3200)
    return
  }
  if (data?.state) applyState(data.state)
  else await pollStatus()
  toast(`已开始控制 ${win.proc}，每 ${fmtNum(safeInterval.value)} ${prefs.unit === 'm' ? '分钟' : '秒'}翻 ${safeLines.value} 行`, 'success', 2600)
}

async function stopMacro() {
  const { data } = await postJson('/__autopager/stop', {})
  if (data?.state) applyState(data.state)
  else {
    status.running = false
    status.waitingFocus = false
  }
}

async function toggleRun() {
  playClick()
  if (busyStep.value) return
  if (running.value) {
    await stopMacro()
    toast('已停止外部翻页宏', 'info', 2000)
    return
  }
  await startMacro()
}

async function manualStep(direction) {
  playClick()
  const win = selectedWin.value
  if (!win || busyStep.value) return
  busyStep.value = true
  try {
    const { ok, data } = await postJson('/__autopager/step', {
      hwnd: win.hwnd,
      lines: safeLines.value,
      direction,
    })
    if (!ok) {
      const code = data?.error || ''
      if (code === 'focus-failed') toast('无法切换到目标窗口，请先手动点击一次该窗口', 'info', 3200)
      else if (code === 'window-closed') toast('目标窗口已关闭，请刷新窗口列表', 'info', 3200)
      else toast('翻页操作失败，请刷新窗口列表后重试', 'error', 3200)
    }
  } finally {
    busyStep.value = false
  }
}

onMounted(async () => {
  await loadWindows(false)
  await pollStatus()
  pollTimer = setInterval(pollStatus, 800)
  uiTimer = setInterval(() => (nowTick.value = Date.now()), 180)
  window.addEventListener('focus', pollStatus)
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
  if (uiTimer) clearInterval(uiTimer)
  window.removeEventListener('focus', pollStatus)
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

watch(
  () => prefs.unit,
  () => normalizePrefs(),
)
</script>

<style scoped>
.ap-root { display: flex; flex-direction: column; gap: var(--g3); padding-bottom: var(--g2); }

/* 目标窗口 */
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
.ap-refresh {
  display: inline-flex; align-items: center; gap: var(--gap-icon-sm); flex: none;
  height: var(--ctl-sm); padding: 0 var(--g3); border-radius: var(--r-pill);
  background: var(--fill-1); color: var(--text-2); font: 600 var(--t-footnote)/1 var(--font-sans);
  border: 1px solid transparent; cursor: pointer;
}
.ap-refresh:hover:not(:disabled) { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 35%, transparent); }
.ap-refresh:disabled { opacity: 0.5; cursor: default; }
.ap-refresh .icon-bi { display: inline-block; }
.ap-refresh .spinning { animation: ap-spin 0.8s linear infinite; }
@keyframes ap-spin { to { transform: rotate(360deg); } }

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
  background: rgba(255, 159, 10, 0.1); border: 1px solid rgba(255, 159, 10, 0.26);
}
.ap-bridge-warn b { display: block; font-size: var(--t-footnote); color: var(--text-1); margin-bottom: var(--gh); }
.ap-bridge-warn span { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2); }
.ap-bridge-warn code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--t-caption); padding: 0 var(--g1); border-radius: var(--r-xs); background: var(--fill-1); }

.ap-win-row { margin-top: var(--g3); }
.ap-win-select {
  width: 100%; height: var(--ctl-lg); padding: 0 var(--g3);
  border-radius: var(--r-xl); border: 1px solid var(--line); background: var(--fill-1);
  color: var(--text-1); font: 600 var(--t-footnote)/1 var(--font-sans);
  outline: none; cursor: pointer;
  text-overflow: ellipsis;
}
.ap-win-select:focus { border-color: var(--accent); }
.ap-win-select:disabled { opacity: 0.64; cursor: default; }
.ap-win-meta {
  display: flex; align-items: center; gap: var(--gap-icon); margin-top: var(--g2);
  font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2);
  min-width: 0;
}
.ap-win-meta span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ap-win-meta b { font-weight: var(--fw-semibold); color: var(--text-1); }
.ap-win-meta.muted { color: var(--text-3); }
.ap-win-meta.muted span { white-space: normal; }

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
  border: 1px solid var(--line); background: var(--fill-1);
  color: var(--text-1); font: 600 var(--t-footnote)/1 var(--font-sans); cursor: pointer; outline: none;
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
  background: color-mix(in srgb, var(--color-text, #141413) 88%, #ff453a);
  color: #fff;
  box-shadow: 0 8px 20px rgba(20, 20, 30, 0.22);
}

/* 状态舞台 */
.ap-stage { padding: var(--g4) var(--g4) var(--g3); transition: border-color var(--dur-3) ease, background var(--dur-3) ease; }
.ap-stage.running {
  color: #fff;
  border-color: rgba(255, 255, 255, 0.24);
  background: linear-gradient(135deg, #0a84ff 0%, #5e5ce6 55%, #bf5af2 100%);
  box-shadow: 0 14px 30px rgba(60, 50, 180, 0.26);
}
.ap-stage.running.waiting { background: linear-gradient(135deg, #f59e0b 0%, #f97316 55%, #ec4899 100%); }
.ap-stage.running.error { background: linear-gradient(135deg, #64748b 0%, #475569 100%); }

.ap-stage-top { display: flex; align-items: center; justify-content: space-between; gap: var(--g3); font-size: var(--t-footnote); }
.ap-live { display: inline-flex; align-items: center; gap: var(--gap-icon); font-weight: var(--fw-semibold); }
.ap-live-dot {
  width: 7px; height: 7px; border-radius: 50%; background: #fff;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.26);
  animation: ap-pulse 1.3s ease-in-out infinite;
}
@keyframes ap-pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
.ap-stage-target { opacity: 0.86; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 58%; }

.ap-stage-main { display: flex; align-items: center; gap: var(--g3); margin: var(--g3) 0; }
.ap-stage-ico {
  width: 48px; height: 48px; border-radius: var(--r-2xl); flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(255, 255, 255, 0.2);
  animation: ap-bob 1.6s ease-in-out infinite;
}
@keyframes ap-bob { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(2px); } }
.ap-stage-info { min-width: 0; }
.ap-stage-info b { display: block; font-size: var(--t-title3); line-height: var(--lh-title3); font-weight: var(--fw-semibold); margin-bottom: var(--gh); }
.ap-stage-info span { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); opacity: 0.9; }
.ap-stage-info em { font-style: normal; font-weight: var(--fw-bold); font-size: var(--t-callout); font-variant-numeric: tabular-nums; }
.ap-stage-bar { height: 6px; border-radius: var(--r-pill); overflow: hidden; background: rgba(255, 255, 255, 0.24); margin-bottom: var(--g2); }
.ap-stage-fill { display: block; height: 100%; border-radius: inherit; background: rgba(255, 255, 255, 0.95); transition: width 0.18s linear; }
.ap-stage-tip { display: flex; align-items: flex-start; gap: var(--g1); font-size: var(--t-footnote); line-height: var(--lh-footnote); opacity: 0.84; }

.ap-idle-head { display: flex; align-items: center; gap: var(--g3); margin-bottom: var(--g3); }
.ap-idle-ico {
  width: 32px; height: 32px; border-radius: var(--r-md); flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--accent-soft);
}
.ap-idle-head b { display: block; font-size: var(--t-body); line-height: var(--lh-body); font-weight: var(--fw-semibold); color: var(--text-1); }
.ap-idle-head span { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3); margin-top: var(--gh); }
.ap-guide { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--g2); }
.ap-guide li { display: flex; align-items: flex-start; gap: var(--g2); font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2); }
.ap-g-num {
  width: 18px; height: 18px; border-radius: 50%; flex: none; margin-top: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--fill-1); color: var(--text-2); font-size: var(--t-caption); font-weight: var(--fw-bold);
}
.ap-error {
  display: flex; align-items: flex-start; gap: var(--gap-icon); margin-top: var(--g3);
  padding: var(--g2) var(--g3); border-radius: var(--r-xl); background: rgba(255, 69, 58, 0.1);
  font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--red);
}

@media (max-width: 520px) {
  .ap-set-grid { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .ap-live-dot, .ap-stage-ico, .ap-spinner, .spinning { animation: none; }
}
</style>
