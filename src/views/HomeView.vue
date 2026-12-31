<template>
  <div class="view home-view">
    <header class="home-head rise">
      <!-- 自定义提示条与「完成」同处一行，不占用额外高度，避免把卡片底部缩放手柄挤出窗口 -->
      <div v-if="editMode" class="edit-hint">
        <Icon name="wand" :size="14" />
        <span class="eh-text">拖右下角把手调整大小，或点卡片右上角按钮隐藏</span>
        <button class="reset-layout" @click="resetLayout">
          <Icon name="refresh" :size="12.5" /> 恢复默认
        </button>
      </div>
      <div class="home-actions">
        <button v-if="!editMode" class="edit-btn" @click="enterEdit">
          <Icon name="pencil" :size="12.5" /> 自定义
        </button>
        <button v-else class="edit-btn done" @click="exitEdit">
          <Icon name="check" :size="14" :stroke="2.6" /> 完成
        </button>
      </div>
    </header>

    <!-- 主页小组件：日期倒计时 + 天气（计时状态已统一到顶栏灵动岛），尺寸可自定义调节 -->
    <div class="bento" :class="{ editing: editMode }">
      <section
        v-show="dateCountdown.showOnHome && !isHidden('countdown')"
        class="widget w-countdown rise"
        :class="[dragClass('countdown'), 'mode-' + dateInfo.mode]"
        :style="widgetStyle('countdown')"
        :data-cols="currentCols('countdown')"
        :data-rows="currentRows('countdown')"
        :draggable="editMode"
        role="button"
        tabindex="0"
        :aria-label="`${dateEventName} 日期倒计时，点击打开设置`"
        @click="openCountdownWidget"
        @keydown.enter.prevent="openCountdownWidget"
        @dragstart="onDragStart($event, 'countdown')"
        @dragover="onDragOver($event, 'countdown')"
        @drop="onDrop($event, 'countdown')"
        @dragend="onDragEnd"
      >
        <WidgetEditBar
          v-if="editMode"
          :index="visibleIndex('countdown')"
          :total="visibleCount"
          @move="moveWidget('countdown', $event)"
          @hide="hideWidget('countdown')"
        />

        <div class="cd-top">
          <span class="cd-event">
            <span class="cd-ico"><Icon name="hourglass" :size="15" color="#fff" /></span>
            <b>{{ dateEventName }}</b>
          </span>
          <span class="cd-date">{{ dateTargetText ? dateTargetText + (dateWeekday ? ' · ' + dateWeekday : '') : '未设置目标日期' }}</span>
        </div>

        <div class="cd-main">
          <template v-if="dateInfo.mode === 'unset'">
            <span class="cd-unset">未设置目标日期</span>
          </template>
          <template v-else-if="dateInfo.mode === 'today'">
            <span class="cd-today">今天</span>
            <span class="cd-today-sub">就是目标日</span>
          </template>
          <template v-else>
            <span class="cd-pre">{{ dateInfo.mode === 'future' ? '距离目标日还有' : '目标日已过去' }}</span>
            <span class="cd-num">{{ dateInfo.number }}</span>
            <span class="cd-unit">天</span>
          </template>
        </div>

        <div class="cd-foot">
          <span>{{ dateInfo.mode === 'unset' ? '点击卡片前往设置日期' : '点击卡片修改事件与日期' }}</span>
          <Icon name="chevron-right" :size="12" color="rgba(255,255,255,.85)" />
        </div>

        <WidgetResizeHandle
          v-if="editMode"
          :cols="currentCols('countdown')"
          :rows="currentRows('countdown')"
          :resizing="resizingId === 'countdown'"
          @resize-start="onResizeStart($event, 'countdown')"
        />
      </section>

      <section
        v-show="!isHidden('weather')"
        class="widget w-weather rise"
        :class="dragClass('weather')"
        :style="widgetStyle('weather')"
        :data-cols="currentCols('weather')"
        :data-rows="currentRows('weather')"
        :draggable="editMode"
        @dragstart="onDragStart($event, 'weather')"
        @dragover="onDragOver($event, 'weather')"
        @drop="onDrop($event, 'weather')"
        @dragend="onDragEnd"
      >
        <WidgetEditBar
          v-if="editMode"
          :index="visibleIndex('weather')"
          :total="visibleCount"
          @move="moveWidget('weather', $event)"
          @hide="hideWidget('weather')"
        />

        <!-- 参照鸿蒙服务卡片库「2*4 card_weather」：
             顶部左侧定位图标 + 城市，右侧刷新 + 当前天气图标（对齐右上角）
             中部大号粗体温度 + 右侧天气状况与高/低温；底部 6 列逐小时预报 -->
        <div class="wx-top">
          <button class="wx-city" @click="openCityPicker" :title="'点击切换城市（当前 ' + weatherCityLabel + '）'">
            <Icon name="pin" :size="15" color="#fff" />
            <span class="wx-city-name">{{ weatherCityLabel }}</span>
            <Icon name="chevron-down" :size="11" color="#fff" />
          </button>
          <div class="wx-top-r">
            <button class="wx-refresh" :class="{ spinning: weatherLoading }" @click="loadWeather(true)" title="刷新天气">
              <Icon name="refresh" :size="12" color="#fff" />
            </button>
            <span class="wx-now-ico">
              <WeatherIcon :name="weather ? weather.icon : 'cloud-sun'" :size="20" :color="weather ? wxIconColor(weather.icon) : '#fff'" />
            </span>
          </div>
        </div>

        <!-- 温度（左）+ 天气状况 / 高低温（右） -->
        <div class="wx-hero">
          <span class="wx-temp">
            {{ weather ? fmtTemp(weather.temp) : (weatherLoading ? '…' : '--') }}<i>°</i>
          </span>
          <div class="wx-hero-r">
            <strong class="wx-cond">{{ weather ? weather.text : (weatherLoading ? '加载中' : '--') }}</strong>
            <span v-if="weather" class="wx-range">{{ fmtTemp(weather.high) }}°<em>/</em>{{ fmtTemp(weather.low) }}°</span>
            <span v-else class="wx-range-sub">{{ weatherSourceLabel }}</span>
          </div>
        </div>

        <p v-if="weatherError" class="wx-error" @click="onWeatherStatusClick">{{ weather ? '刷新失败，正在展示上次数据 · 点击重试' : '天气加载失败 · 点击查看原因' }}</p>
        <p v-else-if="weather?.fallbackNote" class="wx-error" :title="weather.fallbackNote" @click="openCityPicker">备用数据源 · 点此查看原因</p>
        <p v-if="alertHeadline" class="wx-alert" :title="alertHeadline">
          <Icon name="bell" :size="12" color="#fff" />
          <span>{{ alertHeadline }}</span>
        </p>

        <!-- 实时详情：仅 2/3 行高的大尺寸展示，80% 白平铺文字 -->
        <div v-if="weather" class="wx-details">
          <span v-if="weatherAqiText">{{ weatherAqiText }}</span>
          <span>体感 {{ fmtTemp(weather.feels) }}°</span>
          <span>湿度 {{ weather.humidity }}%</span>
          <span v-if="weatherWindText">{{ weatherWindText }}</span>
          <span v-if="weatherVisibility">{{ weatherVisibility }}</span>
          <span v-if="sunTimes.sunrise">日出 {{ sunTimes.sunrise }}</span>
          <span v-if="sunTimes.sunset" class="wx-sunset"><WeatherIcon name="sunset" :size="14" /> 日落 {{ sunTimes.sunset }}</span>
        </div>

        <!-- 逐小时预报：等宽列（时间 / 图标 / 温度），对应鸿蒙卡片底部预报条 -->
        <div v-if="weather && hourItems.length" class="wx-hourly">
          <div v-for="(h, i) in hourItems" :key="i" class="wx-hour">
            <span class="wh-t">{{ h.time }}</span>
            <WeatherIcon :name="h.icon" :size="18" :color="wxIconColor(h.icon)" />
            <b>{{ fmtTemp(h.temp) }}°</b>
          </div>
        </div>

        <!-- 多日预报：仅大尺寸展示，沿用鸿蒙 20% 白数据条底板 -->
        <div v-if="weather && dayItems.length" class="wx-daily">
          <div v-for="(d, i) in dayItems" :key="i" class="wx-day">
            <span class="wd-name">{{ d.name }}</span>
            <WeatherIcon :name="d.icon" :size="16" :color="wxIconColor(d.icon)" />
            <span class="wd-low">{{ fmtTemp(d.low) }}°</span>
            <span class="wd-bar" aria-hidden="true">
              <i :style="{ left: d.barLeft + '%', width: d.barWidth + '%' }" />
            </span>
            <span class="wd-high">{{ fmtTemp(d.high) }}°</span>
          </div>
        </div>

        <WidgetResizeHandle
          v-if="editMode"
          :cols="currentCols('weather')"
          :rows="currentRows('weather')"
          :resizing="resizingId === 'weather'"
          @resize-start="onResizeStart($event, 'weather')"
        />
      </section>
    </div>

    <!-- 已隐藏组件：自定义模式下可放回 -->
    <Transition name="capsule">
      <section v-if="editMode && hiddenWidgets.length" class="hidden-tray">
        <div class="ht-head">
          <Icon name="plus-square" :size="15" />
          <span>已隐藏的组件</span>
          <span class="ht-hint">点击即可放回主页</span>
        </div>
        <div class="ht-list">
          <button
            v-for="id in hiddenWidgets"
            :key="id"
            class="ht-chip"
            @click="showWidget(id)"
          >
            <Icon :name="WIDGET_REG[id].icon" :size="15" />
            {{ WIDGET_REG[id].title }}
            <span class="ht-add"><Icon name="plus" :size="11" :stroke="3" /></span>
          </button>
        </div>
      </section>
    </Transition>

    <!-- 天气数据来源归因（遵循和风天气注明来源条款） -->
    <p v-if="weather" class="home-weather-attr">
      天气数据来源：<a :href="(weather.attrLinks && weather.attrLinks[0]) || 'https://developer.qweather.com/attribution.html'" target="_blank" rel="noopener">{{ weather.attribution || '和风天气' }}</a>
    </p>

    <!-- 切换城市弹窗 -->
    <div v-if="cityOpen" class="modal-mask home-modal" @click="cityOpen = false">
      <div class="modal city-modal" @click.stop>
        <h3>城市与天气来源</h3>
        <div class="weather-src-box">
          <div class="wsb-left">
            <b>{{ currentSourceTitle }}</b>
            <span>{{ currentSourceSub }}</span>
          </div>
          <button class="btn btn-outline wsb-btn" @click="goWeatherSettings">{{ settings.weather.provider === 'qweather' ? '和风接口设置' : '切换数据源' }}</button>
        </div>
        <p v-if="weatherError" class="city-warn">{{ weatherError }}</p>
        <p v-else-if="weather?.fallbackNote" class="city-warn">{{ weather.fallbackNote }}</p>
        <div class="city-input-row">
          <input v-model="cityInput" class="form-input" placeholder="输入城市或区县名，如：朝阳、海淀、成都" @keyup.enter="queryCities(true)" />
          <button class="btn btn-primary" :disabled="citySaving" @click="queryCities(true)">搜索</button>
        </div>
        <div v-if="cityResults.length" class="city-results">
          <button v-for="c in cityResults" :key="(c.id || c.lat) + c.city" class="city-result-item" @click="applyCityObj(c)">
            <span>{{ c.fullName }}</span>
            <span class="cri-sub">{{ c.id ? 'ID ' + c.id : Math.round(c.lat * 100) / 100 + ', ' + Math.round(c.lon * 100) / 100 }}</span>
          </button>
        </div>
        <div class="hot-cities">
          <button v-for="c in hotCities" :key="c" class="hot-city-chip" @click="applyCity(c)">{{ c }}</button>
        </div>
        <button class="btn btn-ghost btn-block" style="margin-top:12px" :disabled="citySaving" @click="locateMe">
          <Icon name="globe" :size="15" /> 使用浏览器定位当前位置
        </button>
        <p class="city-tip">天气数据每 15 分钟缓存更新一次，避免频繁请求消耗额度。城市搜索实时查询，不存储地理数据。</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue'
import Icon from '../components/Icon.vue'
import WeatherIcon from '../components/WeatherIcon.vue'
import WidgetEditBar from '../components/WidgetEditBar.vue'
import WidgetResizeHandle from '../components/WidgetResizeHandle.vue'
import { useToast } from '../composables/useToast.js'
import { useSettings } from '../composables/useSettings.js'
import {
  fetchWeather, fetchWeatherFull, searchCity, searchCities, isQWeatherConfigured, qweatherIcon,
} from '../services/weather.js'
import { navigateTo } from '../services/toolBus.js'
import { requestTool } from '../composables/useToolIntent.js'
import { useDateCountdown } from '../composables/useDateCountdown.js'

const { toast } = useToast()
const { settings } = useSettings()
const {
  state: dateCountdown,
  info: dateInfo,
  eventName: dateEventName,
  targetText: dateTargetText,
  weekday: dateWeekday,
} = useDateCountdown()

/* ============================================================
   主页组件自定义布局
   - 网格：5 列 × 固定行高，卡片以 列 × 行 占格
   - 小组件尺寸始终可调（2/3/5 列 × 1/2/3 行，排除 4 列宽）
   - 持久化到 localStorage（旧版布局会自动清理）
   ============================================================ */
const LAYOUT_KEY = 'aitab-home-layout-v4'
const GRID_COLS = 5
const ALLOWED_COLS = [2, 3, 5]
const ALLOWED_ROWS = [1, 2, 3]
const WIDGET_REG = {
  countdown: { title: '日期倒计时', icon: 'hourglass', cols: 5, rows: 1 },
  weather: { title: '天气', icon: 'cloud-sun', cols: 5, rows: 3 },
}
const DEFAULT_ORDER = ['countdown', 'weather']

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}
function snapAllowed(v, allowed) {
  let best = allowed[0]
  for (const a of allowed) {
    if (Math.abs(a - v) < Math.abs(best - v)) best = a
  }
  return best
}

function loadLayout() {
  const fallback = { order: [...DEFAULT_ORDER], cols: {}, rows: {}, hidden: [] }
  try {
    const raw = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null')
    if (!raw || !Array.isArray(raw.order)) return fallback
    const order = raw.order.filter((id) => WIDGET_REG[id])
    // 新增的小组件按默认顺序补到前面，已有组件的顺序、尺寸与隐藏状态保持不动
    for (const id of [...DEFAULT_ORDER].reverse()) {
      if (!order.includes(id)) order.unshift(id)
    }
    const hidden = Array.isArray(raw.hidden)
      ? [...new Set(raw.hidden.filter((id) => WIDGET_REG[id]))]
      : []
    const cols = {}
    const rows = {}
    for (const id of order) {
      const reg = WIDGET_REG[id]
      const c = Number(raw.cols?.[id])
      cols[id] = Number.isFinite(c) ? snapAllowed(Math.round(c), ALLOWED_COLS) : reg.cols
      const r = Number(raw.rows?.[id])
      rows[id] = Number.isFinite(r) ? snapAllowed(Math.round(r), ALLOWED_ROWS) : reg.rows
    }
    return { order, cols, rows, hidden }
  } catch {
    return fallback
  }
}

const layout = reactive(loadLayout())

const editMode = ref(false)
const draggingId = ref(null)
const dragOverId = ref(null)
const resizingId = ref(null)

function saveLayout() {
  try {
    localStorage.setItem(
      LAYOUT_KEY,
      JSON.stringify({ order: layout.order, cols: layout.cols, rows: layout.rows, hidden: layout.hidden }),
    )
  } catch {}
}
watch(
  layout,
  () => {
    if (!resizingId.value) saveLayout()
  },
  { deep: true },
)

function enterEdit() {
  editMode.value = true
}
function exitEdit() {
  editMode.value = false
  draggingId.value = null
  dragOverId.value = null
  resizingId.value = null
}

const visibleOrder = computed(() =>
  layout.order.filter((id) => !layout.hidden.includes(id) && (id !== 'countdown' || dateCountdown.showOnHome)),
)
const visibleCount = computed(() => visibleOrder.value.length)
const hiddenWidgets = computed(() =>
  layout.hidden.filter((id) => WIDGET_REG[id] && (id !== 'countdown' || dateCountdown.showOnHome)),
)

// 在工具页重新开启「主页显示」时，把之前在编辑模式里隐藏的倒计时组件放回
watch(
  () => dateCountdown.showOnHome,
  (on) => {
    if (on && layout.hidden.includes('countdown')) {
      layout.hidden = layout.hidden.filter((x) => x !== 'countdown')
    }
  },
)

function openCountdownWidget() {
  if (editMode.value) return
  requestTool('date-countdown')
  navigateTo('tools')
}

function visibleIndex(id) {
  return visibleOrder.value.indexOf(id)
}
function isHidden(id) {
  return layout.hidden.includes(id)
}
function currentCols(id) {
  return layout.cols[id] || WIDGET_REG[id].cols
}
function currentRows(id) {
  return layout.rows[id] || WIDGET_REG[id].rows
}
function widgetStyle(id) {
  const idx = visibleIndex(id)
  return {
    order: idx < 0 ? 0 : idx,
    gridColumn: `span ${currentCols(id)}`,
    gridRow: `span ${currentRows(id)}`,
    animationDelay: `${0.04 + Math.max(0, idx) * 0.05}s`,
  }
}
function dragClass(id) {
  return {
    'drag-over': dragOverId.value === id && draggingId.value !== id,
    dragging: draggingId.value === id,
    resizing: resizingId.value === id,
  }
}

function hideWidget(id) {
  if (!layout.hidden.includes(id)) layout.hidden.push(id)
  if (id === 'countdown') dateCountdown.showOnHome = false
  toast(`已隐藏「${WIDGET_REG[id].title}」，可在底部恢复`)
}
function showWidget(id) {
  layout.hidden = layout.hidden.filter((x) => x !== id)
  if (id === 'countdown') dateCountdown.showOnHome = true
  if (!layout.order.includes(id)) layout.order.push(id)
}
function moveWidget() {}
function resetLayout() {
  layout.order = [...DEFAULT_ORDER]
  layout.cols = {}
  layout.rows = {}
  layout.hidden = []
  dateCountdown.showOnHome = true
  toast('主页布局已恢复默认')
}

/* 拖动右下角把手调整卡片大小：按网格 列 × 行 吸附 */
function onResizeStart(e, id) {
  if (!editMode.value) return
  e.preventDefault()
  const grid = e.currentTarget.closest('.bento')
  if (!grid) return
  const gs = getComputedStyle(grid)
  const gap = parseFloat(gs.columnGap) || 13
  const rowGap = parseFloat(gs.rowGap) || gap
  const rowH = parseFloat(gs.gridAutoRows) || 228
  const rect = grid.getBoundingClientRect()
  const scale = grid.offsetWidth ? rect.width / grid.offsetWidth : 1
  const colW = (grid.offsetWidth - gap * (GRID_COLS - 1)) / GRID_COLS
  const startX = e.clientX
  const startY = e.clientY
  const startCols = currentCols(id)
  const startRows = currentRows(id)
  resizingId.value = id
  draggingId.value = null
  dragOverId.value = null

  function onMove(ev) {
    const dx = (ev.clientX - startX) / scale
    const dy = (ev.clientY - startY) / scale
    const nextCols = snapAllowed(startCols + Math.round(dx / (colW + gap)), ALLOWED_COLS)
    const nextRows = clamp(startRows + Math.round(dy / (rowH + rowGap)), ALLOWED_ROWS[0], ALLOWED_ROWS[ALLOWED_ROWS.length - 1])
    if (layout.cols[id] !== nextCols) layout.cols[id] = nextCols
    if (layout.rows[id] !== nextRows) layout.rows[id] = nextRows
  }
  function onUp() {
    resizingId.value = null
    saveLayout()
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

/* 拖拽排序（单组件时为空操作，保留接口与交互壳） */
function onDragStart(e) {
  if (!editMode.value || resizingId.value) e.preventDefault()
}
function onDragOver() {}
function onDrop() {}
function onDragEnd() {}

/* ---------- 实时天气（和风全量数据，15 分钟自动刷新） ---------- */
const weather = ref(null)
const weatherLoading = ref(false)
const weatherError = ref('')
const weatherCityLabel = computed(() => weather.value?.city || settings.weather.city || '天气')
const cityOpen = ref(false)
const cityInput = ref('')
const citySaving = ref(false)
const cityResults = ref([])
const hotCities = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '西安', '南京', '重庆']

function round0(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '--'
  return Math.round(Number(v))
}
/* 负号换成排版减号（−3° 而不是 -3°），贴近 iOS 天气的数字观感 */
function fmtTemp(v) {
  return String(v).replace('-', '−')
}
/* 天气图标配色：晴天暖黄、多云淡黄、其余白色，贴近 iOS 天气图标 */
function wxIconColor(name) {
  if (name === 'sun') return '#FFD60A'
  if (name === 'cloud-sun') return '#FFE08A'
  if (name === 'moon') return '#F5ECCB'
  return '#FFFFFF'
}
function hourLabel(iso, i) {
  if (i === 0) return '现在'
  const s = String(iso || '')
  if (s.includes('T')) return s.slice(11, 13) + ':00'
  return s
}
function dayName(iso, i) {
  if (i === 0) return '今天'
  if (i === 1) return '明天'
  if (i === 2) return '后天'
  const s = String(iso || '')
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(s)
  if (Number.isNaN(d.getTime())) return ''
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
}
function fmtClock(iso) {
  const s = String(iso || '')
  if (s.includes('T')) return s.slice(11, 16)
  return s
}

const weatherAqiText = computed(() => {
  const w = weather.value
  if (!w || w.aqi == null) return ''
  return 'AQI ' + w.aqi + (w.aqiCategory ? ' · ' + w.aqiCategory : '')
})
const weatherWindText = computed(() => {
  const w = weather.value
  if (!w) return ''
  if (w.windScale != null && w.windScale !== '') return w.windScale + ' 级风'
  if (w.wind != null) return Math.round(Number(w.wind)) + ' m/s'
  return ''
})
const weatherVisibility = computed(() => {
  const v = Number(weather.value?.current?.visibility?.value)
  if (!Number.isFinite(v) || v <= 0) return ''
  const km = v / 1000
  return '能见度 ' + (km >= 10 ? Math.round(km) : km.toFixed(1)) + ' km'
})
const sunTimes = computed(() => {
  const a = weather.value?.daily?.[0]?.astro
  return { sunrise: fmtClock(a?.sunrise), sunset: fmtClock(a?.sunset) }
})
const alertHeadline = computed(() => {
  const a = weather.value?.alerts?.[0]
  if (!a) return ''
  return (a.headline || a.senderName || '气象预警') + ' · ' + (a.eventType?.name || '气象') + '预警'
})

/* 按 iOS 天气小组件的尺寸取舍：
   - 小尺寸（2 列）：只留城市、温度、图标与状况
   - 中尺寸（1 行）：5 列对齐 iOS 中号组件（6 小时 + 5 天），3 列只留逐小时
   - 大尺寸（2/3 行）：逐小时 + 更多天数的多日预报 */
const hourItems = computed(() => {
  const list = weather.value?.hourly || []
  if (!list.length) return []
  const cols = currentCols('weather')
  const rows = currentRows('weather')
  // 鸿蒙 2×4 卡片底部固定 6 列；2 列窄卡 4 列；大尺寸 5 列放宽到 8 列
  let count
  if (cols === 2) count = 4
  else if (cols === 3) count = 6
  else count = rows === 1 ? 6 : 8
  return list.slice(0, count).map((h, i) => ({
    time: hourLabel(h.forecastTime, i),
    temp: round0(h.temperature?.value),
    icon: qweatherIcon(h.condition?.code),
  }))
})
const dayItems = computed(() => {
  const list = weather.value?.daily || []
  if (!list.length) return []
  const cols = currentCols('weather')
  const rows = currentRows('weather')
  // 鸿蒙 2×4 天气卡片只展示逐小时预报；多日预报仅 2/3 行高的大尺寸追加
  let count
  if (rows === 1) count = 0
  else if (rows === 2) count = cols === 2 ? 5 : 6
  else count = 10
  const out = list.slice(0, count).map((d, i) => {
    const day = d.daytime || d
    return {
      name: dayName(d.forecastStartTime, i),
      icon: qweatherIcon(day?.condition?.code ?? d.condition?.code),
      text: day?.condition?.text || d.condition?.text || '',
      low: round0(d.temperatureMin?.value),
      high: round0(d.temperatureMax?.value),
      barLeft: 0,
      barWidth: 100,
    }
  })
  const lows = out.map((x) => Number(x.low)).filter(Number.isFinite)
  const highs = out.map((x) => Number(x.high)).filter(Number.isFinite)
  const lo = lows.length ? Math.min(...lows) : 0
  const hi = highs.length ? Math.max(...highs) : 1
  const span = Math.max(1, hi - lo)
  out.forEach((x) => {
    const low = Number(x.low)
    const high = Number(x.high)
    if (!Number.isFinite(low) || !Number.isFinite(high)) return
    x.barLeft = Math.max(0, Math.min(94, ((low - lo) / span) * 100))
    x.barWidth = Math.max(6, Math.min(100 - x.barLeft, ((high - low) / span) * 100))
  })
  return out
})

async function loadWeather(force = false) {
  if (weatherLoading.value) return
  weatherLoading.value = true
  weatherError.value = ''
  const req = {
    city: settings.weather.city,
    lat: settings.weather.lat,
    lon: settings.weather.lon,
    force,
  }
  try {
    if (settings.weather.provider === 'qweather' && isQWeatherConfigured()) {
      try {
        weather.value = await fetchWeatherFull(req)
      } catch {
        weather.value = await fetchWeather(req)
      }
    } else {
      weather.value = await fetchWeather(req)
    }
  } catch (e) {
    weatherError.value = e?.message || '天气加载失败'
  } finally {
    weatherLoading.value = false
  }
}
const weatherSourceLabel = computed(() => (settings.weather.provider === 'qweather' ? '和风天气实时接口' : 'Open-Meteo 实时天气'))
const currentSourceTitle = computed(() => {
  if (settings.weather.provider !== 'qweather') return '当前数据源：Open-Meteo（免 Key）'
  return isQWeatherConfigured() ? '当前数据源：和风天气 QWeather（已配置）' : '和风天气接口（凭据未填完整）'
})
const currentSourceSub = computed(() => {
  if (settings.weather.provider !== 'qweather') return '可在设置中切换为和风天气专属接口'
  if (!isQWeatherConfigured()) return '填写 API Host 与凭据后使用和风专属气象数据'
  return settings.weather.authType === 'jwt' ? 'JWT（Ed25519）认证 · ' + (settings.weather.apiHost || '') : 'API Key 认证 · ' + (settings.weather.apiHost || '')
})
function onWeatherStatusClick() {
  if (weatherError.value) toast(weatherError.value, 'error', 5000)
  else loadWeather(true)
}
function goWeatherSettings() {
  cityOpen.value = false
  navigateTo('settings', 'weather')
}
function openCityPicker() {
  if (editMode.value) return
  cityInput.value = settings.weather.city || ''
  cityResults.value = []
  cityOpen.value = true
}
async function queryCities(applyIfSingle = false) {
  const clean = cityInput.value.trim()
  if (!clean || citySaving.value) return
  citySaving.value = true
  try {
    const list = await searchCities(clean)
    cityResults.value = list
    if (!list.length) toast('未找到与「' + clean + '」匹配的城市', 'info')
    else if (applyIfSingle && list.length === 1) await applyCityObj(list[0])
  } catch (e) {
    toast(e?.message || '城市搜索失败', 'error', 3600)
  } finally {
    citySaving.value = false
  }
}
async function applyCityObj(found) {
  const prev = {
    city: settings.weather.city,
    locationId: settings.weather.locationId,
    lat: settings.weather.lat,
    lon: settings.weather.lon,
  }
  settings.weather.city = found.city
  settings.weather.locationId = found.id || ''
  settings.weather.lat = found.lat
  settings.weather.lon = found.lon
  await loadWeather(true)
  if (weatherError.value) {
    settings.weather.city = prev.city
    settings.weather.locationId = prev.locationId
    settings.weather.lat = prev.lat
    settings.weather.lon = prev.lon
    toast(weatherError.value, 'error', 4200)
    return
  }
  cityOpen.value = false
  toast('天气已切换为 ' + (found.fullName || found.city), 'success')
}
async function applyCity(name) {
  const clean = String(name || '').trim()
  if (!clean || citySaving.value) return
  citySaving.value = true
  try {
    const found = await searchCity(clean)
    await applyCityObj(found)
  } catch (e) {
    toast(e?.message || '未找到该城市或天气请求失败', 'error', 4200)
  } finally {
    citySaving.value = false
  }
}
function locateMe() {
  if (!navigator.geolocation) { toast('当前环境不支持浏览器定位', 'info'); return }
  citySaving.value = true
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        const { latitude, longitude } = pos.coords
        settings.weather.lat = latitude
        settings.weather.lon = longitude
        settings.weather.city = '当前位置'
        await loadWeather(true)
        if (weatherError.value) {
          toast(weatherError.value, 'error')
        } else {
          settings.weather.city = weather.value?.city || '当前位置'
          cityOpen.value = false
          toast('已定位并更新当地天气', 'success')
        }
      } catch (e) {
        toast(e?.message || '定位后天气获取失败', 'error')
      } finally {
        citySaving.value = false
      }
    },
    () => { citySaving.value = false; toast('定位被拒绝或超时，请直接输入城市名', 'info', 3000) },
    { timeout: 10000 },
  )
}

let weatherRefreshTimer = null

onMounted(() => {
  loadWeather()
  weatherRefreshTimer = setInterval(() => loadWeather(true), 15 * 60 * 1000)
})
onUnmounted(() => {
  clearInterval(weatherRefreshTimer)
})
</script>

<style scoped>
/* ---------- 主页头部：仅保留「自定义」入口 ---------- */
.home-view {
  padding: 64px 20px 24px 80px;
}
.home-head {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-bottom: 10px;
}
.home-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.edit-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 13px;
  border-radius: 999px;
  font-size: var(--fs-md);
  font-weight: 700;
  color: #fff;
  background: rgba(255, 255, 255, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.42);
  backdrop-filter: blur(18px) saturate(1.6);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 4px 14px rgba(12, 40, 100, 0.16);
  text-shadow: 0 1px 2px rgba(10, 40, 100, 0.25);
  transition: transform var(--dur-3) var(--ease-apple);
}
.edit-btn:hover {
  transform: translateY(-1px);
  background: rgba(255, 255, 255, 0.32);
}
.edit-btn:active {
  transform: scale(var(--press-scale));
}
.edit-btn.done {
  background: linear-gradient(135deg, #ffd60a, #ff9f0a);
  border-color: transparent;
  box-shadow: 0 6px 16px rgba(255, 159, 10, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

/* ---------- 自定义提示条 ---------- */
.edit-hint {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 6px 0 11px;
  border-radius: 999px;
  font-size: var(--fs-sm);
  line-height: 1.3;
  color: var(--text-2);
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px dashed rgba(10, 132, 255, 0.38);
  white-space: nowrap;
  overflow: hidden;
}
.eh-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.edit-hint .icon-bi {
  flex: none;
  color: var(--accent);
}
.reset-layout {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  font-size: var(--fs-sm);
  font-weight: 700;
  color: var(--accent);
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: inset 0 1px 0 var(--glass-rim);
  transition: transform 0.18s ease, background 0.18s ease;
}
.reset-layout:hover {
  background: var(--glass-bg-strong);
  transform: translateY(-1px);
}
.reset-layout:active {
  transform: scale(var(--press-scale));
}

/* ---------- 编辑模式 ---------- */
.bento.editing .widget {
  outline: 1.5px dashed rgba(255, 255, 255, 0.72);
  outline-offset: -1px;
}
.bento.editing .widget:hover {
  transform: none;
}
.bento.editing .widget.resizing {
  outline: 2px solid #ffd60a;
  outline-offset: -1px;
  box-shadow: 0 0 0 4px rgba(255, 214, 10, 0.28), var(--glass-shadow-hover);
}
.bento.editing .widget button {
  pointer-events: none;
}
.bento.editing .widget .w-edit,
.bento.editing .widget .w-edit * {
  pointer-events: auto;
}
.bento.editing .w-weather .wx-refresh,
.bento.editing .w-weather .wx-city {
  visibility: hidden;
}

/* ---------- 已隐藏组件回收区 ---------- */
.hidden-tray {
  margin-top: 14px;
  padding: 14px 15px 15px;
  border-radius: 22px;
  background: var(--float-bg);
  backdrop-filter: blur(28px) saturate(1.8);
  -webkit-backdrop-filter: blur(28px) saturate(1.8);
  border: 1.5px dashed var(--line-strong);
  box-shadow: 0 10px 28px rgba(30, 45, 75, 0.16), inset 0 1px 0 var(--glass-rim);
  flex: none;
}
.ht-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: var(--fs-lg);
  font-weight: 700;
  color: var(--text-1);
}
.ht-head .icon-bi {
  color: var(--accent);
}
.ht-hint {
  margin-left: auto;
  font-size: var(--fs-sm);
  font-weight: 500;
  color: var(--text-3);
}
.ht-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.ht-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 8px 0 13px;
  border-radius: 999px;
  font-size: var(--fs-md);
  font-weight: 600;
  color: var(--text-1);
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  box-shadow: inset 0 1px 0 var(--glass-rim);
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s ease;
}
.ht-chip:hover {
  transform: translateY(-2px);
  background: var(--glass-bg-strong);
}
.ht-chip:active {
  transform: scale(var(--press-scale));
}
.ht-add {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #3aa5ff, #0a84ff);
  box-shadow: 0 3px 8px rgba(10, 132, 255, 0.35);
}

/* ---------- Bento 网格：5 列 × 高行高 ---------- */
.bento {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  grid-auto-rows: 228px;
  gap: 13px;
  align-content: start;
  flex: none;
}
.widget {
  position: relative;
  display: flex;
  flex-direction: column;
  border-radius: 26px;
  overflow: hidden;
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}
.widget:hover {
  transform: translateY(-2px);
}

/* ---------- 日期倒计时小组件：与工具页共用状态 ---------- */
.w-countdown {
  position: relative;
  padding: 14px 18px 13px;
  justify-content: space-between;
  color: #fff;
  font-family: var(--font-sans);
  border-radius: 28px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 45%, #c026d3 100%);
  box-shadow: 0 12px 30px rgba(76, 29, 149, 0.26);
  cursor: pointer;
}
.w-countdown::after {
  content: '';
  position: absolute;
  right: -44px;
  top: -58px;
  width: 190px;
  height: 190px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.22), transparent 68%);
  pointer-events: none;
}
.w-countdown.mode-today { background: linear-gradient(135deg, #f97316 0%, #ec4899 55%, #a855f7 100%); }
.w-countdown.mode-past { background: linear-gradient(135deg, #475569 0%, #6d28d9 100%); }
.w-countdown.mode-unset { background: linear-gradient(135deg, #64748b 0%, #7c3aed 100%); }
.bento.editing .w-countdown { cursor: default; }
.cd-top { position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.cd-event { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.cd-event b { font-size: var(--fs-lg); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 200px; text-shadow: 0 1px 2px rgba(40, 15, 90, 0.22); }
.cd-ico {
  width: 25px; height: 25px; border-radius: 8px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(255, 255, 255, 0.2);
}
.cd-date { font-size: var(--fs-sm); opacity: 0.86; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cd-main { position: relative; z-index: 1; display: flex; align-items: baseline; gap: 7px; min-width: 0; }
.cd-pre { font-size: var(--fs-md); opacity: 0.88; white-space: nowrap; }
.cd-num { font-size: 44px; font-weight: 800; line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; text-shadow: 0 2px 6px rgba(40, 15, 90, 0.2); }
.cd-unit { font-size: var(--fs-xl); font-weight: 700; opacity: 0.9; }
.cd-today { font-size: 38px; font-weight: 800; line-height: 1; }
.cd-today-sub { font-size: var(--fs-lg); opacity: 0.9; }
.cd-unset { font-size: var(--fs-2xl); font-weight: 700; opacity: 0.92; }
.cd-foot { position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; font-size: var(--fs-sm); opacity: 0.82; }
.w-countdown[data-rows='2'] { padding: 18px 20px 16px; }
.w-countdown[data-rows='2'] .cd-main { flex: 1; align-items: center; }
.w-countdown[data-rows='2'] .cd-num { font-size: 68px; }
.w-countdown[data-rows='2'] .cd-unit { font-size: var(--fs-3xl); }
.w-countdown[data-rows='3'] { padding: 20px 22px 18px; }
.w-countdown[data-rows='3'] .cd-main { flex: 1; align-items: center; }
.w-countdown[data-rows='3'] .cd-num { font-size: 82px; }
.w-countdown[data-rows='3'] .cd-unit { font-size: 20px; }
.w-countdown[data-rows='3'] .cd-today { font-size: 62px; }
.w-countdown[data-cols='2'] { padding: 12px 13px; }
.w-countdown[data-cols='2'] .cd-event b { font-size: var(--fs-md); max-width: 110px; }
.w-countdown[data-cols='2'] .cd-date { display: none; }
.w-countdown[data-cols='2'] .cd-num { font-size: 36px; }
.w-countdown[data-cols='2'] .cd-pre { font-size: var(--fs-sm); }
.w-countdown[data-cols='2'] .cd-foot span { font-size: var(--fs-xs); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.w-countdown[data-cols='3'] .cd-event b { max-width: 140px; }

/* ---------- 天气：参照鸿蒙服务卡片库 2*4 天气卡片 ----------
   设计源：HarmonyOS Service Widget library.pix → 2*4 card_weather（300×140，圆角 20）
   - 背景：#2E6BE0 → #3F7FE9 → #4C8FEF → #92C8FD 纵向渐变 + 1px 内侧白描边
   - 顶部：定位图标 + 城市（HarmonyHeiTi Medium）；右上角为当前天气图标
   - 中部：40px 粗体温度 + 28px 半粗度符号；右侧 12px 天气状况与「24°/16°」高低温
   - 底部：6 列等宽逐小时预报（时间 / 图标 / 温度）
   本实现按卡片宽度等比放大（5 列约 ×1.75、3 列约 ×1.25、2 列约 ×0.85），
   2/3 行高的大尺寸追加平铺详情与多日预报（沿用 20% 白数据条底板）。 */
.w-weather {
  padding: 14px;
  gap: 0;
  color: #fff;
  font-family: var(--font-sans);
  border-radius: 28px;
  background: linear-gradient(180deg, #2e6be0 0%, #3f7fe9 25%, #4c8fef 50%, #92c8fd 100%);
  border: 1px solid rgba(255, 255, 255, 0.28);
  box-shadow: 0 12px 30px rgba(15, 50, 130, 0.24);
}

/* 顶部：定位图标 + 城市（左），刷新 + 当前天气图标（右） */
.wx-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  flex: none;
}
.wx-city {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: #fff;
  font-family: inherit;
  font-size: var(--fs-xl);
  font-weight: 500;
  line-height: 1;
  min-width: 0;
  max-width: 100%;
  transition: opacity 0.18s ease;
}
.wx-city:hover { opacity: 0.86; }
.wx-city .icon-bi { flex: none; }
.wx-city .icon-bi:first-child {  font-size: var(--fs-2xl) !important; }
.wx-city .icon-bi:last-child {  font-size: var(--fs-sm) !important; opacity: 0.72; }
.wx-city-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-top: 1px;
}
.wx-top-r {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.wx-refresh {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: rgba(255, 255, 255, 0.16);
  border: 0;
  flex: none;
  transition: background 0.18s ease;
}
.wx-refresh:hover { background: rgba(255, 255, 255, 0.28); }
.wx-refresh .icon-bi {  font-size: var(--fs-md) !important; }
.wx-refresh.spinning .icon-bi { animation: spinAnim 0.9s linear infinite; }
@keyframes spinAnim { to { transform: rotate(360deg); } }
.wx-now-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.wx-now-ico .wico {  font-size: 22px !important; }

/* 大号粗体温度（左） + 天气状况 / 高低温（右） */
.wx-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  flex: none;
  margin-top: 6px;
}
.wx-temp {
  display: inline-flex;
  align-items: flex-start;
  font-size: 54px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.wx-temp i {
  font-style: normal;
  font-size: 0.7em;
  font-weight: 600;
  line-height: 1;
  margin-top: -0.06em;
  margin-left: 1px;
}
.wx-hero-r {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  text-align: right;
  min-width: 0;
  padding-top: 2px;
}
.wx-cond {
  font-size: 14.5px;
  font-weight: 500;
  line-height: 1.15;
  white-space: nowrap;
}
.wx-range {
  display: inline-flex;
  align-items: baseline;
  font-size: 14.5px;
  font-weight: 500;
  line-height: 1.15;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.wx-range em {
  font-style: normal;
  margin: 0 2px;
  opacity: 0.72;
}
.wx-range-sub {
  font-size: var(--fs-sm);
  color: rgba(255, 255, 255, 0.8);
  white-space: nowrap;
}

/* 错误 / 预警提示（仅大尺寸显示） */
.wx-error {
  flex: none;
  margin: 6px 0 0;
  padding: 4px 9px;
  border-radius: 10px;
  font-size: var(--fs-sm);
  line-height: 1.4;
  color: #fff;
  background: rgba(20, 35, 90, 0.28);
  cursor: pointer;
}
.wx-alert {
  flex: none;
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 6px 0 0;
  font-size: var(--fs-sm);
  font-weight: 500;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.92);
}
.wx-alert span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

/* 平铺详情行：80% 白，仅 2/3 行高大尺寸显示 */
.wx-details {
  display: none;
  flex: none;
  flex-wrap: wrap;
  gap: 2px 0;
  margin-top: 6px;
  font-size: var(--fs-sm);
  color: rgba(255, 255, 255, 0.8);
  line-height: 1.5;
}
.wx-details span { white-space: nowrap; }
.wx-details .wx-sunset { display: inline-flex; align-items: center; gap: 4px; }
.w-weather[data-cols='2'] .wx-details .wico { font-size: var(--fs-sm) !important; }
.w-weather[data-cols='5'][data-rows='3'] .wx-details .wico { font-size: var(--fs-2xl) !important; }
.wx-details span:not(:last-child)::after {
  content: '·';
  margin: 0 6px;
  opacity: 0.5;
}

/* 逐小时：等宽列（时间 / 图标 / 温度） */
.wx-hourly {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 2px;
  flex: none;
  margin-top: 10px;
}
.wx-hour {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 0;
}
.wx-hour .wh-t {
  font-size: var(--fs-sm);
  font-weight: 500;
  color: rgba(255, 255, 255, 0.9);
  white-space: nowrap;
  line-height: 1;
}
.wx-hour .wico {
  font-size: 20px !important;
  flex: none;
}
.wx-hour b {
  font-size: var(--fs-lg);
  font-weight: 500;
  white-space: nowrap;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

/* 多日：仅大尺寸展示；数据条底板按鸿蒙规范为 20% 白 */
.wx-daily {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  justify-content: space-evenly;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.2);
}
.wx-day {
  display: grid;
  grid-template-columns: 44px 20px 32px minmax(40px, 1fr) 32px;
  align-items: center;
  column-gap: 8px;
  flex: none;
  font-size: var(--fs-lg);
  line-height: 1.2;
}
.wd-name {
  color: #fff;
  font-weight: 500;
  white-space: nowrap;
}
.wd-low, .wd-high {
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  text-align: center;
}
.wd-low { color: rgba(255, 255, 255, 0.8); }
.wd-high { color: #fff; }
.wx-day .wico {  font-size: 20px !important; }
.wd-bar {
  position: relative;
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.2);
  overflow: hidden;
}
.wd-bar i {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.78), #fff);
}

/* ============================================================
   尺寸取舍：2/3/5 列 × 1/2/3 行（排除 4 列宽）
   ============================================================ */

/* ---- 2 列：小尺寸 ---- */
.w-weather[data-cols='2'] { padding: 11px; }
.w-weather[data-cols='2'] .wx-city { font-size: var(--fs-sm); gap: 3px; }
.w-weather[data-cols='2'] .wx-city .icon-bi:first-child {  font-size: var(--fs-md) !important; }
.w-weather[data-cols='2'] .wx-city .icon-bi:last-child {  font-size: var(--fs-2xs) !important; }
.w-weather[data-cols='2'] .wx-refresh { width: 18px; height: 18px; }
.w-weather[data-cols='2'] .wx-refresh .icon-bi {  font-size: var(--fs-xs) !important; }
.w-weather[data-cols='2'] .wx-top-r { gap: 4px; }
.w-weather[data-cols='2'] .wx-now-ico .wico {  font-size: var(--fs-3xl) !important; }
.w-weather[data-cols='2'] .wx-temp { font-size: 38px; }
.w-weather[data-cols='2'] .wx-cond,
.w-weather[data-cols='2'] .wx-range { font-size: var(--fs-sm); }
.w-weather[data-cols='2'] .wx-hero-r { gap: 2px; padding-top: 1px; }
.w-weather[data-cols='2'] .wx-hour { gap: 3px; }
.w-weather[data-cols='2'] .wx-hour .wh-t { font-size: var(--fs-2xs); }
.w-weather[data-cols='2'] .wx-hour .wico {  font-size: 15px !important; }
.w-weather[data-cols='2'] .wx-hour b { font-size: var(--fs-sm); }
.w-weather[data-cols='2'] .wx-details { font-size: var(--fs-2xs); }
.w-weather[data-cols='2'] .wx-day {
  grid-template-columns: 28px 15px 22px minmax(16px, 1fr) 22px;
  column-gap: 4px;
  font-size: var(--fs-sm);
}
.w-weather[data-cols='2'] .wx-day .wico {  font-size: var(--fs-xl) !important; }
.w-weather[data-cols='2'] .wd-bar { height: 4px; }

/* ---- 5 列：等比放大 2×4 卡片---- */
.w-weather[data-cols='5'] { padding: 20px; }
.w-weather[data-cols='5'] .wx-city { font-size: 20px; gap: 7px; }
.w-weather[data-cols='5'] .wx-city .icon-bi:first-child {  font-size: 22px !important; }
.w-weather[data-cols='5'] .wx-city .icon-bi:last-child {  font-size: var(--fs-xl) !important; }
.w-weather[data-cols='5'] .wx-refresh { width: 28px; height: 28px; }
.w-weather[data-cols='5'] .wx-refresh .icon-bi {  font-size: 15px !important; }
.w-weather[data-cols='5'] .wx-top-r { gap: 10px; }
.w-weather[data-cols='5'] .wx-now-ico .wico {  font-size: 30px !important; }
.w-weather[data-cols='5'] .wx-temp { font-size: 70px; }
.w-weather[data-cols='5'] .wx-cond,
.w-weather[data-cols='5'] .wx-range { font-size: 20px; }
.w-weather[data-cols='5'] .wx-hero-r { gap: 4px; padding-top: 2px; }
.w-weather[data-cols='5'] .wx-hour { gap: 5px; }
.w-weather[data-cols='5'] .wx-hour .wh-t { font-size: var(--fs-xl); }
.w-weather[data-cols='5'] .wx-hour .wico {  font-size: 26px !important; }
.w-weather[data-cols='5'] .wx-hour b { font-size: 17px; }
.w-weather[data-cols='5'] .wx-details { font-size: 15px; }
.w-weather[data-cols='5'] .wx-error,
.w-weather[data-cols='5'] .wx-alert { font-size: var(--fs-xl); }
.w-weather[data-cols='5'] .wx-day {
  grid-template-columns: 64px 28px 46px minmax(80px, 1fr) 46px;
  column-gap: 12px;
  font-size: var(--fs-2xl);
}
.w-weather[data-cols='5'] .wx-day .wico {  font-size: 24px !important; }
.w-weather[data-cols='5'] .wd-bar { height: 6px; }

/* ---- 1 行高：复刻鸿蒙 2×4 天气卡片构图（无详情、无多日） ---- */
.w-weather[data-rows='1'] .wx-error,
.w-weather[data-rows='1'] .wx-alert,
.w-weather[data-rows='1'] .wx-details { display: none; }

/* 5 列 × 1 行 = 2×4 卡片等比放大：城市/图标 → 温度/状况 → 底部 6 小时 */
.w-weather[data-cols='5'][data-rows='1'] { padding: 20px 20px 19px; }
.w-weather[data-cols='5'][data-rows='1'] .wx-hero { margin-top: 6px; }
.w-weather[data-cols='5'][data-rows='1'] .wx-hourly { margin-top: auto; }

/* 3 列 / 2 列 × 1 行：温度区纵向居中，逐小时贴底 */
.w-weather[data-cols='3'][data-rows='1'] { padding: 15px; }
.w-weather[data-cols='3'][data-rows='1'] .wx-hero { flex: 1; align-items: center; margin-top: 2px; padding: 6px 0; }
.w-weather[data-cols='3'][data-rows='1'] .wx-hourly { margin-top: 0; }
.w-weather[data-cols='2'][data-rows='1'] { padding: 12px 11px; }
.w-weather[data-cols='2'][data-rows='1'] .wx-hero { flex: 1; align-items: center; margin-top: 0; padding: 4px 0; }
.w-weather[data-cols='2'][data-rows='1'] .wx-hourly { margin-top: 0; }

/* ---- 2 行高：追加平铺详情 + 多日 ---- */
.w-weather[data-rows='2'] { padding-bottom: 16px; }
.w-weather[data-rows='2'] .wx-hero { margin-top: 8px; }
.w-weather[data-rows='2'] .wx-details { display: flex; margin-top: 9px; }
.w-weather[data-rows='2'] .wx-hourly {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.2);
}
.w-weather[data-rows='2'] .wx-daily { margin-top: 12px; padding-top: 10px; }

/* ---- 3 行高：更舒展的大尺寸 ---- */
.w-weather[data-rows='3'] .wx-hero { margin-top: 12px; }
.w-weather[data-rows='3'] .wx-details { display: flex; margin-top: 12px; }
.w-weather[data-rows='3'] .wx-hourly {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.2);
}
.w-weather[data-rows='3'] .wx-daily { margin-top: 16px; padding-top: 12px; }
.w-weather[data-rows='3'] .wx-hour { gap: 6px; }

/* 各列宽 × 2/3 行高的字号 */
.w-weather[data-cols='5'][data-rows='2'] .wx-temp { font-size: 72px; }
.w-weather[data-cols='5'][data-rows='3'] { padding: 22px 22px 18px; }
.w-weather[data-cols='5'][data-rows='3'] .wx-temp { font-size: 82px; }
.w-weather[data-cols='5'][data-rows='3'] .wx-now-ico .wico {  font-size: 34px !important; }
.w-weather[data-cols='5'][data-rows='3'] .wx-hour .wh-t { font-size: 15px; }
.w-weather[data-cols='5'][data-rows='3'] .wx-hour .wico {  font-size: var(--fs-5xl) !important; }
.w-weather[data-cols='5'][data-rows='3'] .wx-hour b { font-size: var(--fs-3xl); }
.w-weather[data-cols='5'][data-rows='3'] .wx-day { font-size: 17px; }
.w-weather[data-cols='5'][data-rows='3'] .wx-day .wico {  font-size: 26px !important; }
.w-weather[data-cols='5'][data-rows='3'] .wd-bar { height: 7px; }
.w-weather[data-cols='3'][data-rows='2'] .wx-temp { font-size: 52px; }
.w-weather[data-cols='3'][data-rows='3'] { padding: 18px 15px 14px; }
.w-weather[data-cols='3'][data-rows='3'] .wx-temp { font-size: 58px; }
.w-weather[data-cols='3'][data-rows='3'] .wx-hour .wico {  font-size: 22px !important; }
.w-weather[data-cols='2'][data-rows='2'] .wx-temp { font-size: 42px; }
.w-weather[data-cols='2'][data-rows='3'] .wx-temp { font-size: 44px; }

/* ---------- 编辑态：1 行高卡片只留温度与天气，为右侧工具条让位 ---------- */
.bento.editing .w-weather .wx-now-ico { visibility: hidden; }
.bento.editing .w-weather[data-rows='1'] {
  padding: 0 88px 0 16px;
  justify-content: center;
}
.bento.editing .w-weather[data-rows='1'] .wx-top,
.bento.editing .w-weather[data-rows='1'] .wx-details,
.bento.editing .w-weather[data-rows='1'] .wx-hourly,
.bento.editing .w-weather[data-rows='1'] .wx-daily { display: none; }
.bento.editing .w-weather[data-rows='1'] .wx-hero {
  flex: none;
  align-items: center;
  justify-content: space-between;
  margin-top: 0;
  padding: 0;
}
.bento.editing .w-weather[data-rows='1'] .wx-temp { font-size: 40px; }
.bento.editing .w-weather[data-rows='1'] .wx-hero-r {
  flex-direction: row;
  align-items: baseline;
  gap: 8px;
  padding-top: 0;
}

/* ---------- 天气来源归因与城市弹窗 ---------- */
.home-weather-attr {
  text-align: center;
  font-size: var(--fs-sm);
  color: rgba(255, 255, 255, 0.72);
  margin-top: 10px;
  line-height: 1.5;
  text-shadow: 0 1px 2px rgba(8, 30, 80, 0.25);
  flex: none;
}
.home-weather-attr a {
  color: #fff;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.home-modal { z-index: 85; }
.city-modal { padding: 20px; }
.city-modal h3 { font-size: var(--fs-2xl); font-weight: 700; }
.city-input-row { display: flex; gap: 8px; margin-top: 14px; }
.hot-cities { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.hot-city-chip { padding: 5px 11px; border-radius: 999px; background: var(--inset); font-size: var(--fs-md); color: var(--text-2); }
.hot-city-chip:hover { background: var(--accent-soft); color: var(--accent); }
.city-tip { font-size: var(--fs-sm); color: var(--text-3); margin-top: 10px; line-height: 1.5; }
.weather-src-box { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; padding: 10px 12px; border-radius: 14px; background: var(--inset); }
.wsb-left { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.wsb-left b { font-size: var(--fs-md); color: var(--text-1); }
.wsb-left span { font-size: var(--fs-sm); color: var(--text-3); word-break: break-all; }
.wsb-btn { height: 32px; padding: 0 10px; font-size: var(--fs-md); flex: none; }
.city-warn { font-size: var(--fs-sm); color: var(--orange); margin-top: 8px; line-height: 1.45; }
.city-results { margin-top: 8px; max-height: 140px; overflow-y: auto; border-radius: 12px; background: var(--inset); padding: 4px; }
.city-result-item { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 8px; font-size: var(--fs-md); text-align: left; color: var(--text-1); }
.city-result-item:hover { background: var(--accent-soft); color: var(--accent); }
.cri-sub { font-size: var(--fs-xs); color: var(--text-3); flex: none; }
</style>
