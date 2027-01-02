<template>
  <div class="view toolbox-root">
    <!-- 工具列表：打开工具时整层模糊淡出，保留滚动位置与组件状态 -->
    <div
      class="toolbox-list"
      :class="{ 'is-blurred': !!activeTool }"
      :inert="activeTool ? '' : null"
      :aria-hidden="activeTool ? 'true' : undefined"
    >
      <div class="page-head">
        <BlurText class="page-title" tag="h2" text="工具箱" />
        <p class="page-sub">精选课堂工具与实时天气服务，随点随用</p>
      </div>

      <!-- 组件库 #6 伸缩搜索框：聚焦展开、失焦收回成圆钮 -->
      <MotionComp
        class="tools-search"
        comp="search-expand"
        :patches="searchPatches"
        @ready="onSearchReady"
      />

      <div class="cat-row">
        <button
          v-for="c in toolCategories"
          :key="c"
          class="chip"
          :class="{ active: activeCat === c }"
          :aria-pressed="activeCat === c"
          @click="activeCat = c"
        >
          {{ c }}
        </button>
      </div>

      <!-- 工具卡：切换分类时整组重新错落入场（Animated List 口径），悬停抬升 / 按压微缩 -->
      <div v-if="filteredTools.length" class="tool-grid">
        <motion.button
          v-for="(t, i) in filteredTools"
          :key="activeCat + ':' + t.id"
          type="button"
          class="tool-card card"
          :initial="{ opacity: 0, y: 8 }"
          :animate="{ opacity: 1, y: 0, transition: { ...spring.snappy, delay: i * 0.03 } }"
          :while-press="{ scale: 0.97 }"
          @click="openSheet(t)"
        >
          <div class="tool-top">
            <div class="tool-icon">
              <Icon :name="t.icon" :size="24" />
            </div>
            <span v-if="t.tag" class="tool-tag">{{ t.tag }}</span>
          </div>
          <div class="tool-info">
            <p class="tool-name">{{ t.name }}</p>
            <span class="tool-desc">{{ t.desc }}</span>
          </div>
        </motion.button>
      </div>

      <div v-else class="empty-box card">
        <Icon name="search" :size="34" color="var(--text-3)" />
        <p>没有找到匹配的课堂工具</p>
        <UiButton variant="secondary" size="sm" @click="keyword = ''; activeCat = '全部'">重置筛选</UiButton>
      </div>
      <!-- 组件库 #24 扇形菜单：右下角快速切换工具与 AI -->
      <MotionComp
        class="tools-radial"
        comp="um-radial"
        :patches="radialPatches"
        @ready="onRadialReady"
      />
    </div>

    <!-- 工具组件页：与列表同一底面，无遮罩；列表模糊消失后淡入 -->
    <Transition name="tool-fade">
      <div v-if="activeTool" ref="toolPageEl" class="tool-page">
        <header class="tool-head">
          <UiButton variant="secondary" size="sm" class="back-btn" @click="closeSheet">
            <template #icon><Icon name="arrow-left" :size="15" /></template>
            返回
          </UiButton>
          <h2 class="sheet-title">
            <span class="sheet-icon">
              <Icon :name="activeTool.icon" :size="17" />
            </span>
            {{ activeTool.name }}
          </h2>
          <span class="sheet-cat t-footnote">{{ activeTool.category }}</span>
        </header>
        <div class="tool-body">
          <component :is="activeToolComponent" :key="sheetKey" :payload="activePayload" />
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import Icon from '../components/Icon.vue'
import MotionComp from '../motion/MotionComp.vue'
import { navigateTo } from '../services/toolBus.js'
import { tools, toolCategories } from '../data/tools.js'
import { consumeToolRequest, onToolRequest } from '../composables/useToolIntent.js'
import { registerOverlay, unregisterOverlay } from '../composables/useOverlay.js'
import { motion } from 'motion-v'
import { spring } from '../animation/presets.js'
import BlurText from '../components/ui/BlurText.vue'
import UiButton from '../components/ui/UiButton.vue'
import RollCallTool from '../components/tools/RollCallTool.vue'
import TimerTool from '../components/tools/TimerTool.vue'
import AutoPagerTool from '../components/tools/AutoPagerTool.vue'
import DateCountdownTool from '../components/tools/DateCountdownTool.vue'
import WeatherTool from '../components/tools/WeatherTool.vue'
import ClassDutyTool from '../components/tools/ClassDutyTool.vue'
import ExamTool from '../components/tools/ExamTool.vue'

const componentMap = {
  'roll-call': RollCallTool,
  timer: TimerTool,
  'auto-pager': AutoPagerTool,
  'date-countdown': DateCountdownTool,
  weather: WeatherTool,
  'class-duty': ClassDutyTool,
  'exam-schedule': ExamTool,
}

const activeCat = ref('全部')
const keyword = ref('')

/* ---------- 组件库接入：伸缩搜索框 / 扇形菜单 ---------- */
const searchPatches = [
  {
    sel: 'input',
    attr: {
      placeholder: '搜索工具或天气，如：点名、计时、值日、天气…',
      'aria-label': '搜索工具',
    },
  },
]
let searchInput = null
function onSearchReady(root) {
  searchInput = root.querySelector('input')
  if (!searchInput) return
  searchInput.value = keyword.value
  searchInput.addEventListener('input', () => {
    keyword.value = searchInput.value
  })
}
watch(keyword, (v) => {
  if (searchInput && searchInput.value !== v) searchInput.value = v
})

const RADIAL_ITEMS = [
  { label: '随机点名', icon: '<i class="bi bi-dice-5-fill" aria-hidden="true"></i>' },
  { label: '课堂计时器', icon: '<i class="bi bi-stopwatch-fill" aria-hidden="true"></i>' },
  { label: '日期倒计时', icon: '<i class="bi bi-hourglass-split" aria-hidden="true"></i>' },
  { label: 'AI 问答', icon: '<i class="bi bi-stars" aria-hidden="true"></i>' },
]
const radialPatches = RADIAL_ITEMS.flatMap((it, index) => [
  { sel: '.rd-items button', index, attr: { 'aria-label': it.label }, html: it.icon },
])
function onRadialReady(root) {
  if (typeof root.rdSet === 'function') root.rdSet(false)
  const btns = [...root.querySelectorAll('.rd-items button')]
  btns.forEach((btn, i) => {
    btn.addEventListener('click', () => {
      if (i === 0) openToolById('roll-call')
      else if (i === 1) openToolById('timer')
      else if (i === 2) openToolById('date-countdown')
      else if (i === 3) navigateTo('ai')
    })
  })
}

const activeTool = ref(null)
const activePayload = ref(null)
const sheetKey = ref(0)
const toolPageEl = ref(null)
let offToolListener = null

const TOOL_OVERLAY_ID = 'toolbox-tool-page'

const filteredTools = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return tools.filter((t) => {
    const catOk = activeCat.value === '全部' || t.category === activeCat.value
    const kwOk = !kw || `${t.name} ${t.desc} ${t.category} ${t.tag}`.toLowerCase().includes(kw)
    return catOk && kwOk
  })
})

const activeToolComponent = computed(() => (activeTool.value ? componentMap[activeTool.value.id] : null))

function openSheet(t, payload = null) {
  activeTool.value = t
  activePayload.value = payload
  sheetKey.value++
}

function closeSheet() {
  activeTool.value = null
  activePayload.value = null
}

function openToolById(id, payload = null) {
  const t = tools.find((x) => x.id === id)
  if (!t) return
  activeCat.value = '全部'
  openSheet(t, payload)
}

/* 工具页走浮层栈：Escape 只关最上层（工具内全屏优先于工具页） */
watch(activeTool, async (t) => {
  if (t) {
    await nextTick()
    registerOverlay({ id: TOOL_OVERLAY_ID, close: closeSheet, el: toolPageEl.value })
  } else {
    unregisterOverlay(TOOL_OVERLAY_ID)
  }
})

onMounted(() => {
  const req = consumeToolRequest()
  if (req) openToolById(req.id, req.payload)
  offToolListener = onToolRequest(() => {
    const r = consumeToolRequest()
    if (r) openToolById(r.id, r.payload)
  })
})

onBeforeUnmount(() => {
  if (offToolListener) offToolListener()
  unregisterOverlay(TOOL_OVERLAY_ID)
})</script>

<style scoped>
/* 同一底面双层：列表层与工具组件页共用与其它页面一致的内容区（--shell-* 栅格），悬浮按钮始终浮在上层 */
.toolbox-root {
  padding: 0;
  overflow: hidden;
}
.toolbox-root .toolbox-list,
.toolbox-root .tool-page {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  padding: var(--shell-top) var(--shell-right) var(--shell-bottom) var(--shell-left);
  overflow-y: auto;
  overflow-x: hidden;
}
.toolbox-root .toolbox-list {
  z-index: 1;
  transition: opacity var(--dur-3) var(--ease-out) 0.1s, transform var(--dur-5) var(--ease-out) 0.1s;
}
.toolbox-root .toolbox-list.is-blurred {
  opacity: 0;
  transform: translateY(-8px);
  pointer-events: none;
  transition: opacity var(--dur-2) var(--ease-in), transform var(--dur-2) var(--ease-in);
}
.tools-search {
  display: block;
  margin-bottom: var(--g3);
}
/* 组件库 #6 伸缩搜索框：改扁平——纸面底 + 发丝线，聚焦 2px 信号红内描边，不缩放 */
.tools-search :deep(.c-search-expand) {
  --se-sh: inset 0 0 0 1px var(--rule);
}
.tools-search :deep(.se-bg) {
  background: var(--paper-2);
  box-shadow: inset 0 0 0 1px var(--rule);
  border-radius: var(--r-2xl);
  transition: width var(--dur-3) var(--ease-out), transform var(--dur-3) var(--ease-out), box-shadow var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .tools-search :deep(.c-search-expand:hover .se-bg) {
    transform: translateX(-50%);
    box-shadow: inset 0 0 0 1px var(--rule-strong);
  }
}
.tools-search :deep(.c-search-expand:active .se-bg),
.tools-search :deep(.c-search-expand.is-press .se-bg) {
  transform: translateX(-50%);
}
.tools-search :deep(.c-search-expand:focus-within .se-bg),
.tools-search :deep(.c-search-expand.is-open .se-bg) {
  background: var(--paper);
  box-shadow: inset 0 0 0 2px var(--accent);
  transform: translateX(-50%) !important;
  transition: width var(--dur-3) var(--ease-out), transform var(--dur-3) var(--ease-out), box-shadow var(--dur-1) var(--ease-out-quart);
}
.tools-search :deep(.se-ico) {
  color: var(--ink-2);
}
/* 放大镜字形圆重柄轻，墨迹视觉重心偏左上：收缩态整体下移右移 1px 做光学居中（几何框本身已居中，此为视觉矫正） */
.tools-search :deep(.c-search-expand .se-ico) {
  transform: translate(calc(var(--se-w) / 2 - 26px + 1px), 1px);
}
.tools-search :deep(.c-search-expand:focus-within .se-ico),
.tools-search :deep(.c-search-expand.is-open .se-ico),
.tools-search :deep(.c-search-expand:has(.se-in:not(:placeholder-shown)) .se-ico) {
  color: var(--ink);
  transform: translateX(0) rotate(-360deg);
  transition: transform var(--dur-4) var(--ease-out), color var(--dur-1) var(--ease-out-quart);
}
.tools-radial {
  position: absolute;
  right: var(--g3);
  bottom: var(--g3);
  z-index: var(--z-dock-fab);
}
/* 组件库 #24 扇形菜单：主钮与子项改扁平方块，去掉阴影与过冲缓动 */
.tools-radial :deep(.c-um-radial) {
  --rd-sp: var(--ease-out);
}
.tools-radial :deep(.rd-main) {
  border-radius: var(--r-2xl);
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: none;
  transition: transform var(--dur-1) var(--ease-out-quart), background var(--dur-1) var(--ease-out-quart);
}
.tools-radial :deep(.rd-main:active) {
  scale: var(--press-scale);
}
.tools-radial :deep(.rd-items button) {
  border-radius: var(--r-xl);
  background: var(--paper);
  border: 1px solid var(--rule-strong);
  color: var(--ink);
  box-shadow: none;
  transition: transform var(--dur-3) var(--ease-out) calc((3 - var(--n)) * 30ms), opacity var(--dur-2) var(--ease-out), color var(--dur-1) var(--ease-out-quart), border-color var(--dur-1) var(--ease-out-quart);
}
.tools-radial :deep(.rd-items button:hover) {
  color: var(--accent-text);
  border-color: var(--accent);
  background: var(--paper);
}
.tools-radial :deep(.rd-items button:active) {
  transform: translate(var(--dx), var(--dy)) scale(0.97);
}
.cat-row {
  display: flex;
  gap: var(--g2);
  overflow-x: auto;
  padding: var(--gh) 0 var(--g3);
  margin-bottom: var(--g1);
  flex: none;
  scrollbar-width: none;
}
.cat-row::-webkit-scrollbar {
  display: none;
}
.cat-row .chip {
  flex: none;
  cursor: pointer;
}

.tool-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--g3);
  padding-bottom: var(--g3);
}
.tool-card {
  padding: var(--g4);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  text-align: left;
  gap: var(--g3);
  min-height: 140px;
  cursor: pointer;
  transition: background var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .tool-card:hover {
    background: var(--paper-3);
  }
}
.tool-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.tool-icon {
  width: 48px;
  height: 48px;
  border-radius: var(--r-xl);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ink);
  color: var(--paper);
}
.tool-tag {
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  font-weight: var(--fw-semibold);
  padding: var(--gh) var(--g2);
  border-radius: var(--r-sm);
  background: var(--paper-3);
  color: var(--ink-2);
}
.tool-info {
  display: flex;
  flex-direction: column;
  gap: var(--g1);
}
.tool-name {
  font-size: var(--t-title3);
  line-height: var(--lh-title3);
  font-weight: var(--fw-bold);
  color: var(--text-1);
}
.tool-desc {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--ink-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.empty-box {
  padding: var(--g7) var(--g5);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--g3);
  color: var(--text-3);
  font-size: var(--t-body);
}

/* 工具组件页：与列表同一底面，无遮罩无独立背景，仅内容淡入 */
.toolbox-root .tool-page {
  z-index: 2;
}
.tool-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--g2);
  min-height: var(--bar-h);
  margin-bottom: var(--g3);
}
.back-btn {
  flex: none;
}
.sheet-title {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--g2);
  font-size: var(--t-title3);
  line-height: var(--lh-title3);
  font-weight: var(--fw-bold);
  color: var(--text-1);
}
.sheet-icon {
  width: 28px;
  height: 28px;
  border-radius: var(--r-md);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ink);
  color: var(--paper);
  flex: none;
}
.sheet-cat {
  color: var(--ink-2);
  flex: none;
}
.tool-body {
  flex: none;
  padding-bottom: var(--g1);
}

/* 列表淡出约 0.2s 后组件页淡入（只动 opacity / transform，不做模糊） */
.tool-fade-enter-active { transition: opacity var(--dur-5) var(--ease-out) 0.16s, transform var(--dur-5) var(--ease-out) 0.16s; }
.tool-fade-leave-active { transition: opacity var(--dur-2) var(--ease-in), transform var(--dur-2) var(--ease-in); }
.tool-fade-enter-from { opacity: 0; transform: translateY(8px); }
.tool-fade-leave-to { opacity: 0; transform: translateY(-4px); }
</style>
