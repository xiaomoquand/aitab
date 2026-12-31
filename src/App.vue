<template>
  <div class="desktop">
    <span class="desktop-hint">顶部悬浮按钮可切换主题 · 左侧悬浮导航切换页面 · 支持 AI 语音控屏、真实文件预览与课堂大屏工具</span>

    <button v-if="closed" class="relaunch" @click="closed = false; minimized = false">
      <Icon name="logo" :size="26" /> 重新打开工具箱
    </button>

    <!-- 最小化后的桌面悬浮胶囊（实时显示时钟与计时器） -->
    <Transition name="fade">
      <div v-if="minimized && !closed" class="dock-capsule" @click="minimized = false" title="点击恢复班级 AI 工具箱">
        <Icon name="logo" :size="30" />
        <div class="dc-info">
          <b>{{ miniClock }}</b>
          <span>{{ miniSubText }}</span>
        </div>
        <button class="dc-restore" @click.stop="minimized = false">展开</button>
      </div>
    </Transition>

    <!-- 640 × 853 设计稿画布：随视口大小整体等比缩放 -->
    <div class="window-stage" :style="{ '--fit': fitScale, '--ui-scale': uiScale }">
      <div class="app-window" :class="{ 'is-closed': closed || minimized, 'is-home': homeBackdrop }">
        <!-- 一体页面：悬浮按钮之下的完整页面内容；切换时仅内容模糊淡出/淡入，底面保持不动 -->
        <main class="content">
          <Transition name="view-swap" mode="out-in" @after-leave="onViewLeft">
            <component
              :is="viewComponent"
              :key="activeView"
              :theme="theme"
              :ui-scale="uiScale"
              @set-theme="setTheme"
              @set-scale="setScale"
              @navigate="navigate"
            />
          </Transition>
        </main>

        <!-- 顶部悬浮胶囊：品牌文字 + 主题/最小化/关闭 -->
        <div class="float-top">
          <button class="float-brand" @click="navigate('home')" :title="statusTitle">
            <span class="fb-meta">
              <b>班级 AI 工具箱</b>
            </span>
          </button>

          <div class="float-actions">
            <!-- 组件库 #5 日夜开关：作为悬浮的深浅色快捷切换 -->
            <MotionComp class="float-theme" comp="day-night" :scale="0.42" @ready="onDayNightReady" />
            <button class="float-btn" @click="minimized = true" aria-label="最小化到桌面胶囊" title="最小化到桌面胶囊">
              <Icon name="minus" :size="16" :stroke="2.2" />
            </button>
            <button class="float-btn close" @click="confirmOpen = true" aria-label="关闭" title="关闭">
              <Icon name="x" :size="16" :stroke="2.2" />
            </button>
          </div>
        </div>

        <!-- 顶栏居中悬浮计时灵动岛：倒计时/正计时激活时显示 -->
        <TimerIsland class="float-timer" @open="openTimerTool" />

        <!-- 左侧悬浮液态导航：组件库 #13 液态底栏（ios-pill-tabbar）竖向侧边排布 -->
        <nav class="float-dock" aria-label="主导航">
          <MotionComp
            comp="ios-pill-tabbar"
            :script-replace="dockScriptReplace"
            @ready="onDockReady"
          />
        </nav>

        <ToastStack />

        <!-- 计时结束大屏提醒 -->
        <Transition name="fade">
          <div v-if="timerAlertOpen" class="timer-alert-mask" @click.self="dismissTimerAlert">
            <div class="timer-alert-card">
              <div class="ta-emoji">⏰</div>
              <h2>时间到！</h2>
              <p>{{ timerAlertText }}</p>
              <div class="ta-btns">
                <button class="btn btn-ghost" @click="extendTimer(60)">再加 1 分钟</button>
                <button class="btn btn-primary" @click="dismissTimerAlert">好的，知道了</button>
              </div>
            </div>
          </div>
        </Transition>

        <!-- 关闭确认 -->
        <Transition name="fade">
          <div v-if="confirmOpen" class="modal-mask confirm-mask" @click="confirmOpen = false">
            <div class="modal confirm" @click.stop>
              <div class="confirm-icon"><Icon name="warning" :size="26" color="#fff" /></div>
              <h3>关闭班级 AI 工具箱？</h3>
              <p>关闭后可在桌面重新打开。名单、课程表、聊天记录与资料均已自动保存在本机。</p>
              <div class="confirm-btns">
                <button class="btn btn-ghost" @click="confirmOpen = false">取消</button>
                <button class="btn btn-primary" @click="doClose">确认关闭</button>
              </div>
            </div>
          </div>
        </Transition>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import MotionComp from './motion/MotionComp.vue'
import ToastStack from './components/ToastStack.vue'
import HomeView from './views/HomeView.vue'
import FileManager from './views/FileManager.vue'
import AiAssistant from './views/AiAssistant.vue'
import Toolbox from './views/Toolbox.vue'
import SettingsView from './views/SettingsView.vue'
import MotionGallery from './views/MotionGallery.vue'
import Icon from './components/Icon.vue'
import TimerIsland from './components/TimerIsland.vue'
import { MOTION_LIBRARY } from './motion/library.js'
import { useToast } from './composables/useToast.js'
import { useTimer, onTimerFinish } from './composables/useTimer.js'
import { useSettings } from './composables/useSettings.js'
import { requestTool } from './composables/useToolIntent.js'
import { registerAppBridge } from './services/toolBus.js'
import { registerOverlay, unregisterOverlay } from './composables/useOverlay.js'

const { toast } = useToast()
const { settings, isAiConfigured, currentPreset } = useSettings()

/* 开发核对入口：?motion=1 打开动效组件库页面 */
const initialView = (() => {
  try {
    return new URLSearchParams(window.location.search).get('motion') ? 'motion' : 'home'
  } catch {
    return 'home'
  }
})()
const activeView = ref(initialView)
const closed = ref(false)
const minimized = ref(false)
const confirmOpen = ref(false)

const THEME_KEY = 'aitab-theme'
function readTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY)
    return ['light', 'dark', 'auto'].includes(t) ? t : 'light'
  } catch {
    return 'light'
  }
}
const theme = ref(readTheme())

/* 界面缩放 */
const SCALE_KEY = 'aitab-ui-scale'
function readScale() {
  try {
    const v = Number(localStorage.getItem(SCALE_KEY))
    return v >= 0.8 && v <= 1.3 ? v : 1
  } catch {
    return 1
  }
}
const uiScale = ref(readScale())
function setScale(v) {
  uiScale.value = v
  try {
    localStorage.setItem(SCALE_KEY, String(v))
  } catch {}
  toast('界面缩放已调整为 ' + Math.round(v * 100) + '%')
}

/* 按比例适配 */
const DESIGN_W = 640
const DESIGN_H = 853
const FIT_MARGIN = 40
function calcFit() {
  const vw = window.innerWidth || DESIGN_W
  const vh = window.innerHeight || DESIGN_H
  const fit = Math.min((vw - FIT_MARGIN) / DESIGN_W, (vh - FIT_MARGIN) / DESIGN_H)
  return Math.max(0.2, Math.round(fit * 1000) / 1000)
}
const fitScale = ref(calcFit())
function onResize() {
  fitScale.value = calcFit()
}

const viewMap = {
  motion: MotionGallery,
  home: HomeView,
  files: FileManager,
  ai: AiAssistant,
  tools: Toolbox,
  settings: SettingsView,
}
const viewComponent = computed(() => viewMap[activeView.value] || HomeView)

const NAV_ORDER = ['home', 'files', 'ai', 'tools', 'settings']
/* 主页天空底面：离开主页时等旧内容模糊淡出后再收回，避免切换途中底面跳变 */
const homeBackdrop = ref(initialView === 'home')
const dockIndex = computed(() => Math.max(0, NAV_ORDER.indexOf(activeView.value)))

/* 组件库 #13 液态底栏：用 scriptReplace 把演示的 4 个页签换成工程的 5 个导航项
   图标统一使用 Bootstrap Icons（bootstrap-icons 字体），不再手绘 SVG 路径 */
const DOCK_TABS = [
  ['主页', '<i class="bi bi-house-door-fill" aria-hidden="true"></i>'],
  ['文件', '<i class="bi bi-folder-fill" aria-hidden="true"></i>'],
  ['AI', '<i class="bi bi-stars" aria-hidden="true"></i>'],
  ['工具', '<i class="bi bi-grid-fill" aria-hidden="true"></i>'],
  ['设置', '<i class="bi bi-gear-fill" aria-hidden="true"></i>'],
]
const DOCK_W = '51'
const _dockLines = MOTION_LIBRARY['ios-pill-tabbar'].js.split('\n')
const _dockWLine = _dockLines.find((l) => l.includes('const W = ')) || ''
const _dockTLine = _dockLines.find((l) => l.trim().startsWith('const T = ')) || ''
const _dockTabLine = _dockLines.find((l) => l.includes('row.insertAdjacentHTML')) || ''
const _dockKeyLine = _dockLines.find((l) => l.includes('% 4; go(n)')) || ''
const _dockPaintWidthLine = _dockLines.find((l) => l.includes('lens.style.width = (R - L)')) || ''
const _dockPaintTransformLine = _dockLines.find((l) => l.includes('lens.style.transform = `translateX(')) || ''
const _dockArrowLine = _dockLines.find((l) => l.includes('ArrowRight: 1')) || ''
const dockScriptReplace = [
  [_dockWLine, _dockWLine.replace('57.5', DOCK_W)],
  [_dockTLine, '  const T = ' + JSON.stringify(DOCK_TABS)],
  // 页签模板去掉包裹图标的 <svg>，让 Bootstrap Icons 的 <i> 直接作为页签第一个子节点
  [_dockTabLine, _dockTabLine.replace('<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>', '${d}')],
  [_dockKeyLine, _dockKeyLine.replace('% 4', '% 5')],
  // 竖向侧边导航：滑块拉伸方向由横向改为纵向
  [_dockPaintWidthLine, _dockPaintWidthLine.replace('lens.style.width = (R - L)', 'lens.style.height = (R - L)')],
  [_dockPaintTransformLine, _dockPaintTransformLine.replace('translateX(', 'translateY(').replace('scaleY(', 'scaleX(')],
  [_dockArrowLine, _dockArrowLine.replace('ArrowRight: 1, ArrowLeft: -1', 'ArrowDown: 1, ArrowUp: -1')],
]
let dockRoot = null
function onDockReady(root) {
  dockRoot = root
  const tabs = [...root.querySelectorAll('.pt-tab')]
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      const target = NAV_ORDER[i]
      if (target && target !== activeView.value) navigate(target)
    })
  })
  // 把当前页面同步到液态底栏的高亮滑块
  root.ptGo?.(dockIndex.value, false)
}
watch(activeView, () => {
  if (dockRoot?.ptGo) dockRoot.ptGo(dockIndex.value, true)
  if (activeView.value === 'home') homeBackdrop.value = true
})

function onViewLeft() {
  if (activeView.value !== 'home') homeBackdrop.value = false
}

function navigate(target) {
  if (!viewMap[target] || target === activeView.value) return
  activeView.value = target
}

function openTimerTool() {
  requestTool('timer')
  navigate('tools')
}

const mql = window.matchMedia('(prefers-color-scheme: dark)')
function applyTheme() {
  const resolved = theme.value === 'auto' ? (mql.matches ? 'dark' : 'light') : theme.value
  document.documentElement.setAttribute('data-theme', resolved)
}
function setTheme(t, silent = false) {
  theme.value = t
  try { localStorage.setItem(THEME_KEY, t) } catch {}
  applyTheme()
  if (!silent) toast(t === 'auto' ? '已跟随系统外观' : '已切换为' + (t === 'dark' ? '深色' : '浅色') + '模式')
}
watch(theme, applyTheme)

/* 悬浮日夜开关：勾选态跟随当前主题 */
let dnInput = null
function resolvedTheme() {
  return theme.value === 'auto' ? (mql.matches ? 'dark' : 'light') : theme.value
}
function syncDayNight() {
  if (dnInput) dnInput.checked = resolvedTheme() === 'dark'
}
function onDayNightReady(root) {
  dnInput = root.querySelector('input')
  if (!dnInput) return
  dnInput.addEventListener('change', () => setTheme(dnInput.checked ? 'dark' : 'light'))
  syncDayNight()
}
watch(theme, syncDayNight)
mql.addEventListener?.('change', syncDayNight)

/* 品牌胶囊提示 */
const statusTitle = computed(() =>
  isAiConfigured.value
    ? '已接入大模型：' + settings.ai.baseUrl
    : '未配置 API Key，当前使用内置本地智能引擎（可直接点名、计时、控屏）。在设置中填入 Key 即可接入在线大模型。',
)

/* 关闭确认弹窗走浮层栈：Escape 只关最上层 */
const CONFIRM_OVERLAY_ID = 'app-confirm-close'
watch(confirmOpen, async (open) => {
  if (open) {
    await nextTick()
    registerOverlay({
      id: CONFIRM_OVERLAY_ID,
      close: () => { confirmOpen.value = false },
      el: document.querySelector('.modal.confirm'),
    })
  } else {
    unregisterOverlay(CONFIRM_OVERLAY_ID)
  }
})

/* 计时结束大屏提醒 */
const timerAlertOpen = ref(false)
const timerAlertText = ref('倒计时已结束，可以开始下一个课堂环节啦！')
let timerAlertTimer = null
function onTimerFinishAlert() {
  timerAlertText.value = '倒计时已结束，可以开始下一个课堂环节啦！'
  timerAlertOpen.value = true
  clearTimeout(timerAlertTimer)
  timerAlertTimer = setTimeout(() => { timerAlertOpen.value = false }, 60000)
}
function dismissTimerAlert() {
  timerAlertOpen.value = false
  clearTimeout(timerAlertTimer)
}
function extendTimer(sec) {
  const t = useTimer()
  t.startCountdown(sec)
  timerAlertOpen.value = false
  toast('已追加 ' + Math.round(sec / 60) + ' 分钟倒计时', 'success')
}

/* 最小化桌面胶囊 */
const nowTick = ref(new Date())
let clockT = null
const miniClock = computed(() => {
  const d = nowTick.value
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
})
const timer = useTimer()
const miniSubText = computed(() => {
  if (timer.active.value) {
    return (timer.mode.value === 'countdown' ? '倒计时 ' : '计时 ') + timer.formatSeconds(timer.mode.value === 'countdown' ? timer.remainingSec.value : timer.elapsedSec.value)
  }
  return '点击展开工具箱'
})

registerAppBridge({ navigate, setTheme: (t) => setTheme(t, true) })

let unsubTimerFinish = null
onMounted(() => {
  applyTheme()
  syncDayNight()
  window.addEventListener('resize', onResize)
  clockT = setInterval(() => { nowTick.value = new Date() }, 1000)
  unsubTimerFinish = onTimerFinish(onTimerFinishAlert)
})
onUnmounted(() => {
  mql.removeEventListener?.('change', applyTheme)
  mql.removeEventListener?.('change', syncDayNight)
  window.removeEventListener('resize', onResize)
  unregisterOverlay(CONFIRM_OVERLAY_ID)
  clearInterval(clockT)
  clearTimeout(timerAlertTimer)
  unsubTimerFinish && unsubTimerFinish()
  dnInput = null
})

function doClose() {
  confirmOpen.value = false
  minimized.value = false
  closed.value = true
}
</script>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.25s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
.confirm-mask {
  z-index: 80;
}
.confirm {
  width: 82%;
  padding: 26px 22px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.confirm-icon {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--orange), var(--red));
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 10px 24px rgba(255, 100, 60, 0.35);
  margin-bottom: 14px;
}
.confirm h3 {
  font-size: 16.5px;
  font-weight: 700;
}
.confirm p {
  font-size: 12.5px;
  color: var(--text-2);
  margin-top: 7px;
  line-height: 1.6;
}
.confirm-btns {
  display: flex;
  gap: 10px;
  width: 100%;
  margin-top: 20px;
}
.confirm-btns .btn {
  flex: 1;
}

/* ---------- 悬浮顶部胶囊 ---------- */
.float-top {
  position: absolute;
  top: 12px;
  left: 14px;
  right: 14px;
  z-index: 30;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  pointer-events: none;
}
.float-top > * {
  pointer-events: auto;
}
.float-brand,
.float-actions {
  height: 44px;
  display: flex;
  align-items: center;
  border-radius: 999px;
  background: var(--float-bg);
  backdrop-filter: blur(26px) saturate(1.8);
  -webkit-backdrop-filter: blur(26px) saturate(1.8);
  border: 1px solid var(--glass-border);
  box-shadow: 0 10px 28px rgba(30, 45, 75, 0.16), inset 0 1px 0 var(--glass-rim);
  transition: background 0.3s ease, box-shadow 0.25s ease;
}
.float-brand {
  padding: 0 16px;
  min-width: 0;
  text-align: left;
  cursor: pointer;
  transition: transform var(--dur-3) var(--ease-apple);
}
.float-brand:hover {
  transform: translateY(-1px);
  box-shadow: 0 14px 32px rgba(30, 45, 75, 0.2), inset 0 1px 0 var(--glass-rim);
}
.float-brand:active {
  transform: scale(var(--press-scale));
}
.fb-meta {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.fb-meta b {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.2;
  color: var(--text-1);
  white-space: nowrap;
}
.float-actions {
  padding: 0 5px 0 8px;
  gap: 6px;
  flex: none;
}
.float-theme {
  margin-right: 3px;
}
.float-btn {
  position: relative;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-2);
  transition: transform var(--dur-2) var(--ease-apple);
}
/* 触控热区：视觉 30px，用伪元素补到 36px（≈屏幕 44px），不改布局 */
.float-btn::after {
  content: '';
  position: absolute;
  inset: -3px;
}
.float-btn:hover {
  background: var(--inset);
  color: var(--text-1);
}
.float-btn.close:hover {
  background: var(--red);
  color: #fff;
}
.float-btn:active {
  transform: scale(var(--press-scale));
}

/* ---------- 顶栏悬浮计时灵动岛定位 ---------- */
.float-timer {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 32;
}

/* ---------- 左侧悬浮液态导航：组件库 #13 ios-pill-tabbar（竖向） ----------
   保留液态胶囊本体：隐藏演示用的信息流背景与搜索圆钮，把 5 个页签纵向排在左侧 */
.float-dock {
  position: absolute;
  left: 10px;
  top: 86px;
  z-index: 30;
  width: 62px;
  height: 261px;
}
.float-dock :deep(.c-ios-pill-tabbar) {
  width: 62px;
  height: 261px;
  border-radius: 31px;
  overflow: visible;
  background: transparent;
  box-shadow: none;
  isolation: auto;
}
.float-dock :deep(.pt-feed),
.float-dock :deep(.pt-search) {
  display: none;
}
.float-dock :deep(.pt-dock) {
  position: static;
  display: block;
}
.float-dock :deep(.pt-bar) {
  width: 62px;
  height: 261px;
  border-radius: 31px;
}
.float-dock :deep(.pt-row) {
  flex-direction: column;
  width: 50px;
  height: 255px;
  top: 3px;
  left: 6px;
  gap: 0;
}
.float-dock :deep(.pt-tab) {
  flex: none;
  width: 50px;
  height: 51px;
  font-size: 10px;
}
.float-dock :deep(.pt-tab .bi) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  font-size: 21px;
  line-height: 1;
}
.float-dock :deep(.pt-lens) {
  top: 0;
  left: 0;
  width: 50px;
  height: 51px;
  border-radius: 25.5px;
}

.dock-capsule {
  position: fixed;
  right: 28px;
  bottom: 26px;
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px 12px 12px;
  border-radius: 22px;
  background: var(--float-bg);
  backdrop-filter: blur(28px) saturate(1.8);
  -webkit-backdrop-filter: blur(28px) saturate(1.8);
  border: 1px solid var(--glass-border);
  box-shadow: var(--shadow-pop);
  cursor: pointer;
  transition: transform 0.2s ease;
}
.dock-capsule:hover { transform: translateY(-3px); }
.dc-info { display: flex; flex-direction: column; gap: 2px; }
.dc-info b { font-size: 18px; font-variant-numeric: tabular-nums; }
.dc-info span { font-size: 11.5px; color: var(--text-2); }
.dc-restore {
  margin-left: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 12px;
  font-weight: 600;
}
.timer-alert-mask {
  position: absolute;
  inset: 0;
  z-index: 95;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 26px;
}
.timer-alert-card {
  width: 100%;
  padding: 30px 24px 24px;
  border-radius: 28px;
  background: linear-gradient(160deg, var(--card-solid), var(--window-tint-1));
  border: 1px solid var(--glass-border);
  box-shadow: var(--shadow-pop);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  animation: pop var(--dur-6) var(--ease-apple) both;
}
.ta-emoji { font-size: 64px; animation: breathe 1.2s ease-in-out infinite; }
.timer-alert-card h2 { font-size: 30px; font-weight: 800; margin-top: 10px; color: var(--red); letter-spacing: 0.02em; }
.timer-alert-card p { font-size: 13.5px; color: var(--text-2); margin-top: 8px; }
.ta-btns { display: flex; gap: 10px; width: 100%; margin-top: 24px; }
.ta-btns .btn { flex: 1; }
</style>
