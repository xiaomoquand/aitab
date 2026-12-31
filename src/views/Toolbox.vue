<template>
  <div class="view toolbox-root">
    <!-- 工具列表：打开工具时整层模糊淡出，保留滚动位置与组件状态 -->
    <div
      class="toolbox-list"
      :class="{ 'is-blurred': !!activeTool }"
      :inert="activeTool ? '' : null"
      :aria-hidden="activeTool ? 'true' : undefined"
    >
      <div class="tools-head rise">
        <h2 class="page-title">工具箱</h2>
        <p class="page-sub">精选课堂工具与实时天气服务，随点随用</p>
      </div>

      <!-- 组件库 #6 伸缩搜索框：聚焦展开、失焦收回成圆钮 -->
      <MotionComp
        class="tools-search rise"
        style="animation-delay: 0.04s"
        comp="search-expand"
        :patches="searchPatches"
        @ready="onSearchReady"
      />

      <div class="cat-row rise" style="animation-delay: 0.08s">
        <button
          v-for="c in toolCategories"
          :key="c"
          class="chip"
          :class="{ active: activeCat === c }"
          @click="activeCat = c"
        >
          {{ c }}
        </button>
      </div>

      <div v-if="filteredTools.length" class="tool-grid">
        <button
          v-for="(t, i) in filteredTools"
          :key="t.id"
          class="tool-card card rise"
          :style="{ animationDelay: staggerDelay(i, { base: 100 }) }"
          @click="openSheet(t)"
        >
          <div class="tool-top">
            <div class="tool-icon" :style="{ background: `linear-gradient(135deg, ${t.gradient[0]}, ${t.gradient[1]})` }">
              <Icon :name="t.icon" :size="26" color="#fff" />
            </div>
            <span v-if="t.tag" class="tool-tag" :style="{ color: t.gradient[0] }">{{ t.tag }}</span>
          </div>
          <div class="tool-info">
            <p class="tool-name">{{ t.name }}</p>
            <span class="tool-desc">{{ t.desc }}</span>
          </div>
        </button>
      </div>

      <div v-else class="empty-box card">
        <Icon name="search" :size="34" color="var(--text-3)" />
        <p>没有找到匹配的课堂工具</p>
        <button class="btn btn-ghost" @click="keyword = ''; activeCat = '全部'">重置筛选</button>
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
          <button class="back-btn" @click="closeSheet">
            <Icon name="arrow-left" :size="16" /> 返回
          </button>
          <h2 class="sheet-title">
            <span class="sheet-icon" :style="{ background: `linear-gradient(135deg, ${activeTool.gradient[0]}, ${activeTool.gradient[1]})` }">
              <Icon :name="activeTool.icon" :size="18" color="#fff" />
            </span>
            {{ activeTool.name }}
          </h2>
          <span class="sheet-cat">{{ activeTool.category }}</span>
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
import { staggerDelay } from '../utils/stagger.js'
import RollCallTool from '../components/tools/RollCallTool.vue'
import TimerTool from '../components/tools/TimerTool.vue'
import AutoPagerTool from '../components/tools/AutoPagerTool.vue'
import DateCountdownTool from '../components/tools/DateCountdownTool.vue'
import WeatherTool from '../components/tools/WeatherTool.vue'

const componentMap = {
  'roll-call': RollCallTool,
  timer: TimerTool,
  'auto-pager': AutoPagerTool,
  'date-countdown': DateCountdownTool,
  weather: WeatherTool,
}

const activeCat = ref('全部')
const keyword = ref('')

/* ---------- 组件库接入：伸缩搜索框 / 扇形菜单 ---------- */
const searchPatches = [
  {
    sel: 'input',
    attr: {
      placeholder: '搜索工具或天气，如：点名、计时、天气…',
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
/* 同一底面双层：列表层与工具组件页共用 .view 可视区域与让位边距，悬浮按钮始终浮在上层 */
.toolbox-root { padding: 0; overflow: hidden; }
.toolbox-root .toolbox-list {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  padding: 68px 20px 8px 80px;
  overflow-y: auto;
  overflow-x: hidden;
  transition: opacity 0.34s ease 0.1s, filter 0.34s ease 0.1s,
    transform 0.36s cubic-bezier(0.22, 1, 0.36, 1) 0.1s;
}
.toolbox-root .toolbox-list.is-blurred {
  opacity: 0;
  filter: blur(18px);
  transform: scale(0.985);
  pointer-events: none;
  transition: opacity 0.2s ease, filter 0.2s ease, transform 0.22s ease;
}
.tools-search { display: block; margin-bottom: 12px; }
.tools-radial { position: absolute; right: 2px; bottom: 2px; z-index: 20; }
.tools-head { margin-bottom: 14px; }
.searchbox { flex: none; margin-bottom: 12px; }
.search-input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font-size: var(--fs-lg); color: var(--text-1); }
.search-input::placeholder { color: var(--text-3); }
.search-clear { width: 22px; height: 22px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--text-3); background: var(--inset); }
.cat-row { display: flex; gap: 8px; overflow-x: auto; padding: 2px 0 10px; margin-bottom: 6px; flex: none; scrollbar-width: none; }
.cat-row::-webkit-scrollbar { display: none; }
.cat-row .chip { flex: none; cursor: pointer; }

.tool-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding-bottom: 10px; }
.tool-card { padding: 16px 15px 15px; display: flex; flex-direction: column; align-items: stretch; text-align: left; gap: 12px; min-height: 138px; cursor: pointer; }
.tool-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-hover); }
.tool-card:active { transform: scale(var(--press-scale)); }
.tool-top { display: flex; align-items: flex-start; justify-content: space-between; }
.tool-icon { width: 48px; height: 48px; border-radius: 14px; display: flex; align-items: center; justify-content: center; box-shadow: 0 8px 18px rgba(0, 0, 0, 0.16); }
.tool-tag { font-size: var(--fs-sm); font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--inset); }
.tool-info { display: flex; flex-direction: column; gap: 4px; }
.tool-name { font-size: var(--fs-2xl); font-weight: 700; color: var(--text-1); }
.tool-desc { font-size: var(--fs-md); color: var(--text-3); line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

.empty-box { padding: 34px 20px; display: flex; flex-direction: column; align-items: center; gap: 12px; color: var(--text-3); font-size: var(--fs-lg); }

/* 工具组件页：与列表同一底面，无遮罩无独立背景，仅内容淡入 */
.toolbox-root .tool-page {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  padding: 68px 20px 18px 80px;
  overflow-y: auto;
  overflow-x: hidden;
}
.tool-head { flex: none; display: flex; align-items: center; gap: 10px; height: 40px; margin-bottom: 12px; }
.back-btn { display: inline-flex; align-items: center; gap: 4px; font-size: var(--fs-lg); font-weight: 600; color: var(--accent); padding: 6px 12px; border-radius: 999px; background: var(--accent-soft); cursor: pointer; flex: none; }
.back-btn:active { transform: scale(var(--press-scale)); }
.sheet-title { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; font-size: var(--fs-2xl); font-weight: 700; }
.sheet-icon { width: 30px; height: 30px; border-radius: 9px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 10px rgba(0, 0, 0, 0.16); flex: none; }
.sheet-cat { font-size: var(--fs-sm); color: var(--text-3); flex: none; }
.tool-body { flex: none; padding-bottom: 6px; }

/* 列表模糊消失约 0.2s 后组件页淡入；返回时组件页先模糊淡出，列表随后恢复清晰 */
.tool-fade-enter-active { transition: opacity 0.36s ease 0.16s, filter 0.36s ease 0.16s; will-change: opacity, filter; }
.tool-fade-leave-active { transition: opacity 0.18s ease, filter 0.18s ease; will-change: opacity, filter; }
.tool-fade-enter-from { opacity: 0; filter: blur(14px); }
.tool-fade-leave-to { opacity: 0; filter: blur(12px); }
</style>
