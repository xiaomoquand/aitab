<template>
  <MotionConfig reduced-motion="user">
    <TooltipProvider :delay-duration="400" :skip-delay-duration="200">
      <div class="desktop" :class="{ 'is-os-float': isDesktop, 'is-dragging': windowDragging }">
        <span class="desktop-hint">顶部悬浮按钮可切换主题 · 左侧悬浮导航切换页面 · 支持 AI 工具控屏、真实文件预览与课堂大屏工具</span>

        <!-- 息屏：全黑覆盖层盖住整个视口（含桌面背景），只留桌面上的小黑悬浮球；点悬浮球 / 点任意处 / ESC 唤醒 -->
        <PetSleep v-if="petSleep.active" />

        <!-- 桌宠菜单「快捷抽号」：屏幕正中短暂展示抽中结果（5 秒后自动消失） -->
        <RollCallFlash :flash="rollFlash" />

        <button v-if="closed" class="relaunch" @click="reopen">
          <Icon name="logo" :size="20" /> 重新打开工具箱
        </button>

        <!-- 最小化后的桌面悬浮胶囊（实时显示时钟与计时器） -->
        <AnimatePresence>
          <motion.div
            v-if="minimized && !closed"
            class="dock-capsule"
            v-bind="variants.listItem"
            title="点击恢复班级 AI 工具箱"
            @pointerdown="onCapsulePointerDown"
            @click="onCapsuleClick"
          >
            <Icon name="logo" :size="28" />
            <div class="dc-info">
              <b class="num">{{ miniClock }}</b>
              <span>{{ miniSubText }}</span>
            </div>
            <button class="ui-btn primary sm" @click.stop="minimized = false">展开</button>
          </motion.div>
        </AnimatePresence>

        <!-- 640 × 853 设计稿画布：随视口大小整体等比缩放 -->
        <div class="window-stage" :style="{ '--fit': fitScale, '--ui-scale': uiScale, '--stage-w': (640 / uiScale) + 'px' }">
          <div class="app-window" :class="{ 'is-closed': closed || minimized, 'is-home': homeBackdrop }">
            <!-- 一体页面：切换时仅内容模糊淡出 / 聚焦淡入，底面保持不动 -->
            <main class="content">
              <AnimatePresence mode="wait">
                <motion.div :key="activeView" class="view-swap" v-bind="viewVariants">
                  <component
                    :is="viewComponent"
                    :theme="theme"
                    :ui-scale="uiScale"
                    @set-theme="setTheme"
                    @set-scale="setScale"
                    @navigate="navigate"
                  />
                </motion.div>
              </AnimatePresence>
            </main>

            <!-- 顶部悬浮栏：左 16 / 上 16 / 高 44，与侧栏、内容区共用栅格；桌面悬浮窗下整条可拖动 -->
            <div class="shell-bar" @pointerdown="onBarPointerDown">
              <button class="shell-pill shell-brand" @click="onBrandClick" :title="statusTitle">班级 AI 工具箱</button>
              <div class="shell-pill shell-actions">
                <!-- 组件库 #5 日夜开关：作为悬浮的深浅色快捷切换 -->
                <MotionComp class="shell-theme" comp="day-night" :scale="0.42" @ready="onDayNightReady" />
                <UiTooltip><template #trigger>
                  <button class="ui-iconbtn" @click="minimized = true" aria-label="最小化到桌面胶囊">
                    <Icon name="minus" :size="16" />
                  </button>
                </template>最小化到桌面胶囊</UiTooltip>
                <UiTooltip><template #trigger>
                  <button class="ui-iconbtn close" @click="confirmOpen = true" aria-label="关闭">
                    <Icon name="x" :size="16" />
                  </button>
                </template>关闭</UiTooltip>
              </div>
            </div>

            <!-- 顶栏居中悬浮计时灵动岛：独立于 .shell-bar 绝对定位，结束提醒弹窗打开时可浮到其上（仍可点 × 关闭） -->
            <TimerIsland
              class="shell-timer"
              :class="{ 'is-above-modal': timerAlertOpen }"
              @open="openTimerTool"
              @close="dismissTimerAlert"
            />

            <!-- 左侧悬浮液态导航：组件库 #13 液态底栏（ios-pill-tabbar）竖向侧边排布 -->
            <nav class="shell-dock" aria-label="主导航">
              <MotionComp comp="ios-pill-tabbar" :script-replace="dockScriptReplace" @ready="onDockReady" />
            </nav>
          </div>

          <!-- reka-ui 浮层统一落点：位于 .window-stage 之内，定位按缩放系数换算 -->
          <div class="popper-layer" aria-live="polite" />
        </div>

        <!-- Toast（vue-sonner） -->
        <Toaster
          position="top-center"
          :offset="toastOffset"
          :duration="2200"
          :theme="resolvedTheme"
          :gap="8"
          closeButton
          :toast-options="toastOptions"
        />

        <!-- 计时结束大屏提醒 -->
        <UiDialog :open="timerAlertOpen" alert overlay-id="app-timer-alert" :close-on-backdrop="true" @update:open="onTimerAlertUpdate">
          <template #title>
            <span class="ta-badge" :class="{ urgent: true }"><Icon name="timer" :size="26" /></span>
            <span class="ta-title">时间到！</span>
          </template>
          <p class="ta-desc">{{ timerAlertText }}</p>
          <template #actions>
            <button class="ui-btn plain" @click="extendTimer(60)">再加 1 分钟</button>
            <button class="ui-btn plain" @click="dismissTimerAlert">好的，知道了</button>
          </template>
        </UiDialog>

        <!-- 关闭确认 -->
        <UiDialog :open="confirmOpen" alert overlay-id="app-confirm-close" title="关闭班级 AI 工具箱？" @update:open="confirmOpen = $event">
          <p class="ta-desc">关闭后可在桌面重新打开。名单、课程表、聊天记录与资料均已自动保存在本机。</p>
          <template #actions>
            <button class="ui-btn plain" @click="confirmOpen = false">取消</button>
            <button class="ui-btn plain danger" @click="doClose">确认关闭</button>
          </template>
        </UiDialog>
      </div>
    </TooltipProvider>
  </MotionConfig>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { motion, AnimatePresence, MotionConfig } from 'motion-v'
import { TooltipProvider } from 'reka-ui'
import { Toaster } from 'vue-sonner'
import 'vue-sonner/style.css'
import MotionComp from './motion/MotionComp.vue'
import UiDialog from './components/ui/UiDialog.vue'
import UiTooltip from './components/ui/UiTooltip.vue'
import HomeView from './views/HomeView.vue'
import FileManager from './views/FileManager.vue'
import AiAssistant from './views/AiAssistant.vue'
import Toolbox from './views/Toolbox.vue'
import SettingsView from './views/SettingsView.vue'
import MotionGallery from './views/MotionGallery.vue'
import Icon from './components/Icon.vue'
import TimerIsland from './components/TimerIsland.vue'
import PetSleep from './components/PetSleep.vue'
import RollCallFlash from './components/RollCallFlash.vue'
import { petSleep } from './services/petSleep.js'
import { startPetActionPolling, petSay } from './services/petBridge.js'
import { useRollCall } from './composables/useRollCall.js'
import { playWin } from './services/sound.js'
import { MOTION_LIBRARY } from './motion/library.js'
import { useToast } from './composables/useToast.js'
import { useTimer, onTimerFinish } from './composables/useTimer.js'
import { useSettings } from './composables/useSettings.js'
import { requestTool } from './composables/useToolIntent.js'
import { registerAppBridge } from './services/toolBus.js'
import { checkForUpdate } from './services/updater.js'
import { useWindowDrag } from './composables/useWindowDrag.js'
import { variants, spring, tween } from './animation/presets.js'

const { toast } = useToast()
const { settings, isAiConfigured } = useSettings()

/* 页面切换：旧内容淡出 → 新内容上浮淡入（只动 opacity / transform，不做模糊） */
const viewVariants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: tween.out },
  exit: { opacity: 0, y: -4, transition: tween.in },
}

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

/* Electron 桌面悬浮窗模式：无边框透明窗口，面板本体即悬浮窗 */
const isDesktop = typeof window !== 'undefined' && !!window.aitab?.desktop

/* 桌面悬浮窗拖动：顶栏空白区 + 品牌胶囊、最小化后的桌面胶囊（pointer 事件 + IPC 移动窗口） */
const { dragging: windowDragging, startDrag, consumeClick } = useWindowDrag(isDesktop)
/* 顶栏里除品牌胶囊外的按钮 / 开关 / 输入不启动拖动；桌面胶囊里的「展开」按钮不启动拖动 */
const BAR_DRAG_IGNORE = '.shell-actions, button:not(.shell-brand), a, input, textarea, select, label, [role="button"], [contenteditable="true"]'
const CAPSULE_DRAG_IGNORE = 'button, a, input, textarea, select, label, [role="button"], [contenteditable="true"]'
function onBarPointerDown(e) {
  startDrag(e, BAR_DRAG_IGNORE)
}
function onCapsulePointerDown(e) {
  startDrag(e, CAPSULE_DRAG_IGNORE)
}
function onBrandClick() {
  if (consumeClick()) return
  navigate('home')
}
function onCapsuleClick() {
  if (consumeClick()) return
  minimized.value = false
}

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
/* Toast 贴着应用窗口顶部（视口像素 = 窗口顶 + 72 设计稿 px × 缩放） */
const toastOffset = computed(() => Math.round(((window.innerHeight || DESIGN_H) - DESIGN_H * fitScale.value * uiScale.value) / 2 + 72 * fitScale.value * uiScale.value))
const toastOptions = computed(() => ({
  style: {
    fontFamily: 'var(--font-sans)',
    fontSize: `${13 * fitScale.value * uiScale.value}px`,
    borderRadius: `${10 * fitScale.value * uiScale.value}px`,
    background: 'var(--ink)',
    color: 'var(--paper)',
    border: 'none',
    boxShadow: 'none',
  },
}))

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
/* 竖向侧边导航：W 是每一格在拉伸方向（纵向）的步长，必须等于页签高度 52px，
   否则滑块越往下越偏（横向底栏里 W = 页签宽 57.5，竖向改成高 52） */
const DOCK_W = '52'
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
  else {
    // 等旧页面退场（约 160ms）后再收回天空底面
    setTimeout(() => {
      if (activeView.value !== 'home') homeBackdrop.value = false
    }, 170)
  }
})

function navigate(target) {
  if (!viewMap[target] || target === activeView.value) return
  activeView.value = target
}

function openTimerTool() {
  requestTool('timer')
  navigate('tools')
}

/* ---------- 桌宠菜单动作：文件（打开主界面）/ 快速识别屏幕 / 快捷计时 / 快捷抽号 ---------- */
const rollFlash = ref(null)
let rollFlashTimer = 0
const { pickRandom, pickCounts, totalDraws, numberOnly } = useRollCall()

function showRollFlash(student) {
  const count = Math.max(1, Number(pickCounts.value[student.num]) || 1)
  const total = Math.max(count, Number(totalDraws.value) || count)
  const pct = (count / total) * 100
  const pctText = (pct >= 100 ? Math.round(pct) : pct.toFixed(1).replace(/\.0$/, '')) + '%'
  const payload = {
    ts: Date.now(),
    num: student.num,
    name: student.name || '',
    showName: !numberOnly.value && !!student.name,
    count,
    pct: pctText,
  }
  // 桌面版：屏幕正中的独立透明浮层展示（不打开主窗口、不依赖主窗口是否可见）
  if (isDesktop && window.aitab?.showRollFlash) {
    try {
      window.aitab.showRollFlash(payload)
      return
    } catch {}
  }
  rollFlash.value = payload
  clearTimeout(rollFlashTimer)
  rollFlashTimer = setTimeout(() => { rollFlash.value = null }, 5000)
}

function quickRollCall() {
  const res = pickRandom(1)
  const student = res && res.students && res.students[0]
  if (!student) {
    toast(numberOnly.value ? '学号范围无效，请重新设置' : '当前学号范围内没有可抽取对象', 'error')
    return
  }
  showRollFlash(student)
  try { playWin() } catch {}
  // 桌宠联动播报：抽中结果同步到小黑气泡（可在设置 → 桌宠关闭）
  if (settings.general.petSayRollCall) {
    const label = numberOnly.value ? `${student.num} 号` : (student.name ? `${student.name} ${student.num} 号` : `${student.num} 号`)
    try { petSay(`抽到 ${label}`, { seconds: 5 }) } catch {}
  }
}

function openOverlay(name) {
  if (isDesktop && window.aitab?.openOverlay) {
    try {
      const p = window.aitab.openOverlay(name)
      if (p && typeof p.catch === 'function') p.catch(() => {})
      return true
    } catch {}
  }
  return false
}

function onPetAction(action) {
  // 文件：打开主界面并切到文件页（主进程同时把窗口拉回前台）
  if (action === 'files') {
    closed.value = false
    minimized.value = false
    navigate('files')
    return
  }
  // 快捷抽号：不打开主窗口，直接在屏幕正中的浮层展示号码
  if (action === 'rollcall') {
    quickRollCall()
    return
  }
  // 快捷计时：小黑头顶的迷你计时浮层（浏览器 / 开发版回退到工具箱计时页）
  if (action === 'timer' || action === 'tools') {
    if (!openOverlay('timer')) {
      closed.value = false
      minimized.value = false
      requestTool('timer')
      navigate('tools')
    }
    return
  }
  // 快速识别屏幕：右侧独立的屏幕识别浮层（开发版回退到 AI 页）
  if (action === 'screen' || action === 'ai') {
    if (!openOverlay('screen')) {
      closed.value = false
      minimized.value = false
      navigate('ai')
    }
  }
}
let stopPetPolling = null

function reopen() {
  closed.value = false
  minimized.value = false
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
const resolvedTheme = computed(() => (theme.value === 'auto' ? (mql.matches ? 'dark' : 'light') : theme.value))
function syncDayNight() {
  if (dnInput) dnInput.checked = resolvedTheme.value === 'dark'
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
function onTimerAlertUpdate(v) {
  timerAlertOpen.value = v
  if (!v) clearTimeout(timerAlertTimer)
}
function dismissTimerAlert() {
  onTimerAlertUpdate(false)
}
function extendTimer(sec) {
  const t = useTimer()
  t.startCountdown(sec)
  onTimerAlertUpdate(false)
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
let updateTimer = null
onMounted(() => {
  applyTheme()
  syncDayNight()
  window.addEventListener('resize', onResize)
  clockT = setInterval(() => { nowTick.value = new Date() }, 1000)
  unsubTimerFinish = onTimerFinish(onTimerFinishAlert)
  stopPetPolling = startPetActionPolling(onPetAction)
  if (isDesktop) {
    document.documentElement.classList.add('has-os-float')
    try { window.aitab.onReopened(() => reopen()) } catch {}
    // 浮层（快速识别屏幕 / 迷你计时）点「管理模型…」「去设置」时，主进程把窗口唤回并指定页面
    try {
      window.aitab.onNavigate?.((view) => {
        if (typeof view !== 'string' || !view) return
        closed.value = false
        minimized.value = false
        navigate(view)
      })
    } catch {}
  }
  // 启动 10 秒后静默检查新版本（仅桌面壳且已配置 GitHub 更新源时生效）
  updateTimer = setTimeout(async () => {
    try {
      const res = await checkForUpdate()
      if (res?.ok && res.hasUpdate) toast(`发现新版本 v${res.latest}，可在「设置 → 关于」更新`, 'info', 8000)
    } catch {}
  }, 10000)
})
onUnmounted(() => {
  mql.removeEventListener?.('change', syncDayNight)
  window.removeEventListener('resize', onResize)
  clearInterval(clockT)
  clearTimeout(timerAlertTimer)
  clearTimeout(updateTimer)
  clearTimeout(rollFlashTimer)
  stopPetPolling && stopPetPolling()
  unsubTimerFinish && unsubTimerFinish()
  dnInput = null
})

function doClose() {
  confirmOpen.value = false
  minimized.value = false
  closed.value = true
  if (isDesktop) {
    // 悬浮窗模式：隐藏 OS 窗口（进程保留），双击桌面快捷方式可唤回
    try { window.aitab.closeWindow() } catch {}
  }
}
</script>

<style scoped>
.view-swap {
  position: absolute;
  inset: 0;
  transform-origin: center;
}
/* 计时灵动岛：脱离顶栏 flex 流，贴窗口顶部正中（与顶栏同高）；
   平时在抽屉 / 菜单之下（--z-chrome），仅结束提醒弹窗打开时升到弹窗之上，
   保证「计时结束」时的 × 能直接点掉提醒 */
.shell-timer {
  position: absolute;
  top: var(--shell-pad);
  left: 50%;
  transform: translateX(-50%);
  z-index: var(--z-chrome);
}
.shell-timer.is-above-modal {
  z-index: 55;
}
.shell-theme {
  position: relative;
  height: 100%;
  display: flex;
  align-items: center;
}

/* 组件库 #5 日夜开关：MotionComp 缩放的 host 在流内仍占 124×64 原始尺寸，
   会被 flex 居中到外壳上方；改成绝对定位贴住缩放后尺寸（scale 原点 0 0） */
.shell-theme :deep(.motion-comp__host) {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
}

/* 扁平化：去掉渐变 / 光晕 / 投影 / 星星循环闪烁，保留「太阳 + 云 → 月亮 + 星」的隐喻 */
.shell-theme :deep(.c-day-night) {
  --dn-spring: var(--ease-out);
}
.shell-theme :deep(.dn-track) {
  background: var(--accent);
  box-shadow: inset 0 0 0 1px var(--rule);
  transition: background var(--dur-1) var(--ease-out);
}
.shell-theme :deep(.c-day-night input:checked + .dn-track) {
  background: var(--n-15);
  box-shadow: inset 0 0 0 1px var(--rule);
}
.shell-theme :deep(.dn-night) {
  display: none;
}
.shell-theme :deep(.dn-halo) {
  display: none;
}
.shell-theme :deep(.dn-mover) {
  transition: transform var(--dur-3) var(--ease-out);
}
.shell-theme :deep(.dn-orb),
.shell-theme :deep(.c-day-night input:checked + .dn-track .dn-orb) {
  background: var(--n-98);
  box-shadow: none;
  transition: transform var(--dur-3) var(--ease-out), background var(--dur-1) var(--ease-out);
}
.shell-theme :deep(.dn-sun-face) {
  background: transparent;
  box-shadow: none;
  transition: opacity var(--dur-1) var(--ease-out);
}
.shell-theme :deep(.c-day-night input:checked + .dn-track .dn-sun-face) {
  transform: scale(0.62);
  opacity: 0;
}
.shell-theme :deep(.dn-moon-face) {
  background: transparent;
  box-shadow: none;
  transition: opacity var(--dur-1) var(--ease-out), transform var(--dur-3) var(--ease-out);
}
.shell-theme :deep(.c-day-night input:checked + .dn-track .dn-moon-face) {
  transform: none;
  opacity: 1;
}
.shell-theme :deep(.dn-moon-face svg) {
  opacity: 0.55;
}
.shell-theme :deep(.dn-clouds) {
  transition: opacity var(--dur-1) var(--ease-out), transform var(--dur-3) var(--ease-out);
}
.shell-theme :deep(.c-day-night input:checked + .dn-track .dn-clouds) {
  transform: translateY(24px);
  opacity: 0;
}
.shell-theme :deep(.dn-star),
.shell-theme :deep(.c-day-night input:checked + .dn-track .dn-star) {
  color: var(--n-98);
  transform: none;
  animation: none;
  transition: opacity var(--dur-1) var(--ease-out);
}
.shell-theme :deep(.c-day-night input:checked + .dn-track .dn-star) {
  opacity: 1;
}
.ui-iconbtn.close:hover {
  background: var(--red);
  color: var(--on-accent);
}

/* Alert 内部：图标徽章 + 标题 + 说明（扁平纯色，无渐变无阴影无循环动画） */
.ta-badge {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--r-xl);
  color: var(--on-accent);
  background: var(--accent);
  margin-bottom: var(--g3);
}
.ta-badge.urgent {
  background: var(--accent);
}
.ta-title {
  display: block;
  font-size: var(--t-title2);
  line-height: var(--lh-title2);
  font-weight: var(--fw-bold);
  color: var(--ink);
}
.ta-desc {
  margin: 0;
}

/* Toaster 关闭钮：sonner 默认是白底圆形，改为纸面方块 + 墨色叉 + 发丝线，与墨色提示条成一套 */
:global([data-sonner-toast] [data-close-button]) {
  color: var(--ink) !important;
  background: var(--paper) !important;
  border: 1px solid var(--rule-strong) !important;
  border-radius: var(--r-sm) !important;
  box-shadow: none !important;
}
@media (hover: hover) {
  :global([data-sonner-toast] [data-close-button]:hover) {
    background: var(--paper-3) !important;
    border-color: var(--ink) !important;
  }
}
</style>
