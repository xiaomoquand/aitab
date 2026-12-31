<template>
  <div class="weather-tool">
    <!-- 顶部城市与刷新状态栏 -->
    <div class="wt-toolbar">
      <button class="city-btn" @click="toggleCityPanel">
        <Icon name="globe" :size="15" />
        <span class="city-btn-name">{{ cityLabel }}</span>
        <Icon name="chevron-down" :size="14" />
      </button>
      <div class="wt-refresh-box">
        <span class="auto-refresh-tip" title="天气数据每 15 分钟自动刷新一次">
          15分钟自动刷新 · 下次 {{ countdownText }}
        </span>
        <button class="btn btn-outline wt-refresh-btn" :disabled="loading" @click="manualRefresh">
          <Icon name="refresh" :size="14" :class="{ spinning: loading }" />
          {{ loading ? '刷新中' : '立即刷新' }}
        </button>
      </div>
    </div>

    <!-- 城市切换面板 -->
    <div v-if="cityOpen" class="card city-panel">
      <div class="city-search-row">
        <input v-model="cityInput" class="form-input" type="text" placeholder="输入城市名，如：北京、上海、广州" @keyup.enter="queryCities()" />
        <button class="btn btn-primary" :disabled="citySearching" @click="queryCities()">{{ citySearching ? '查询中' : '查询' }}</button>
        <button class="btn btn-ghost" :disabled="citySearching" @click="locateMe">定位</button>
      </div>
      <div class="hot-cities">
        <button v-for="c in hotCities" :key="c" class="chip" :class="{ active: c === cityLabel }" @click="quickCity(c)">{{ c }}</button>
      </div>
      <div v-if="cityResults.length" class="city-results">
        <button v-for="c in cityResults" :key="c.id || (c.lat + ',' + c.lon)" class="city-result-item" @click="applyCityObj(c)">
          <span class="cr-name">{{ c.fullName || c.city }}</span>
          <span class="cr-coord">{{ c.lat.toFixed(2) }}, {{ c.lon.toFixed(2) }}</span>
        </button>
      </div>
      <p v-if="cityMsg" class="city-msg">{{ cityMsg }}</p>
    </div>

    <!-- 首次加载与错误态 -->
    <div v-if="loading && !data" class="card wt-state-box">
      <Icon name="refresh" :size="28" class="spinning" color="var(--accent)" />
      <p>正在从和风天气拉取全量气象数据…</p>
    </div>
    <div v-else-if="error && !data" class="card wt-state-box">
      <Icon name="warning" :size="28" color="var(--orange)" />
      <p class="err-text">{{ error }}</p>
      <button class="btn btn-primary" @click="manualRefresh">重新获取</button>
    </div>

    <template v-if="data">
      <!-- 分区快速跳转 -->
      <div class="wt-nav-chips">
        <button v-for="s in navSections" :key="s.key" class="chip" :class="{ active: activeSection === s.key }" @click="jumpTo(s.key)">
          {{ s.label }}
          <em v-if="s.key === 'alerts' && data.alerts.length" class="nav-badge">{{ data.alerts.length }}</em>
        </button>
      </div>

      <!-- 概览主卡 -->
      <section id="wt-sec-overview" class="wt-hero">
        <div class="wt-hero-top">
          <div class="wt-hero-left">
            <p class="wt-hero-city">{{ data.city }}<span v-if="heroTime"> · {{ heroTime }} 观测</span></p>
            <div class="wt-hero-temp-row">
              <span class="wt-big-temp">{{ data.temp }}°</span>
              <div class="wt-cond-col">
                <strong>{{ data.text }}</strong>
                <span>{{ data.low }}° / {{ data.high }}°</span>
              </div>
            </div>
            <p class="wt-hero-sub">体感 {{ data.feels }}° · 湿度 {{ data.humidity }}% · {{ data.windScale != null ? data.windScale + '级风' : '' }}</p>
          </div>
          <div class="wt-hero-right">
            <WeatherIcon :name="data.icon" :size="78" color="#fff" />
            <div v-if="data.aqi != null" class="aqi-pill" :style="{ background: aqiColor(data) }">
              AQI {{ data.aqi }} · {{ data.aqiCategory }}
            </div>
          </div>
        </div>
        <div class="wt-hero-meta">
          <span>更新时间：{{ fmtClock(data.updatedAt) }}</span>
          <a v-for="link in data.attrLinks.slice(0, 2)" :key="link" :href="link" target="_blank" rel="noopener">数据来源：{{ link.includes('qweather') ? '和风天气' : link }}</a>
        </div>
      </section>

      <div v-if="partialErrors.length" class="wt-error-banner">
        <Icon name="warning" :size="15" />
        <div>
          <strong>部分接口未返回数据：</strong>
          <p v-for="e in partialErrors" :key="e.key">{{ e.label }}：{{ e.msg }}</p>
        </div>
      </div>

      <!-- 天气预警 -->
      <section id="wt-sec-alerts" class="wt-section">
        <div class="wt-sec-head">
          <h3><Icon name="bell" :size="16" /> 天气预警</h3>
          <span class="wt-sec-sub">{{ data.alerts.length ? data.alerts.length + ' 条生效预警' : '当前无预警' }}</span>
        </div>
        <div v-if="!data.alerts.length" class="card wt-safe-card">
          <Icon name="check-circle" :size="18" color="var(--green)" />
          <span>当前位置暂无生效中的气象灾害预警</span>
        </div>
        <div v-for="(a, i) in data.alerts" :key="a.id || i" class="card wt-alert-card" :style="{ borderLeftColor: alertColor(a) }">
          <div class="alert-head">
            <span class="alert-tag" :style="{ background: alertColor(a) }">{{ a.eventType?.name || '气象' }}预警</span>
            <strong>{{ a.headline || a.senderName }}</strong>
          </div>
          <p class="alert-meta">{{ a.senderName }} · 发布时间 {{ fmtIso(a.issuedTime || a.effectiveTime) }} · 解除时间 {{ fmtIso(a.expireTime) }}</p>
          <p class="alert-body">{{ a.description }}</p>
          <div v-if="a.criteria" class="alert-extra"><b>预警标准：</b>{{ a.criteria }}</div>
          <div v-if="a.instruction" class="alert-extra pre-line"><b>防御指南：</b>{{ a.instruction }}</div>
        </div>
      </section>

      <!-- 实时气象指标 -->
      <section id="wt-sec-current" class="wt-section">
        <div class="wt-sec-head">
          <h3><Icon name="clock" :size="16" /> 实时气象全量指标</h3>
          <span class="wt-sec-sub">{{ data.validTime ? fmtIso(data.validTime) : '' }}</span>
        </div>
        <div class="metric-grid">
          <div v-for="m in currentMetrics" :key="m.label" class="card metric-item">
            <span class="metric-label">
              <i v-if="m.metric" class="metric-ico" :style="metricIconStyle(m.metric)" aria-hidden="true" />
              {{ m.label }}
            </span>
            <strong class="metric-value">{{ m.value }}<small v-if="m.unit">{{ m.unit }}</small></strong>
            <span v-if="m.sub" class="metric-sub">{{ m.sub }}</span>
          </div>
        </div>
      </section>

      <!-- 逐小时预报 -->
      <section id="wt-sec-hourly" class="wt-section">
        <div class="wt-sec-head">
          <h3><Icon name="hourglass" :size="16" /> 逐小时预报</h3>
          <span class="wt-sec-sub">共获取 {{ data.hourly.length }} 小时</span>
        </div>
        <div class="wt-sub-chips">
          <button v-for="h in [24, 48, 72, 168]" :key="h" class="chip" :class="{ active: hourlyCount === h }" @click="hourlyCount = h">
            未来{{ h === 168 ? '7天(168h)' : h + '小时' }}
          </button>
        </div>
        <div class="hour-strip">
          <div v-for="(h, i) in hourlyPreview" :key="i" class="hour-card">
            <span class="hour-time">{{ i === 0 ? '现在起' : fmtIso(h.forecastTime) }}</span>
            <WeatherIcon :name="qweatherIcon(h.condition?.code)" :size="30" color="var(--accent)" />
            <strong class="hour-temp">{{ round(h.temperature?.value) }}°</strong>
            <span class="hour-cond">{{ h.condition?.text }}</span>
            <span class="hour-extra">{{ h.wind?.scale ?? 0 }}级风</span>
            <span class="hour-extra">降水 {{ pct(h.precipitation?.probability) }}%</span>
          </div>
        </div>
        <div class="card table-wrap">
          <table class="wt-table">
            <thead>
              <tr><th>时间</th><th>天气</th><th>气温/体感</th><th>湿度</th><th>风向风力</th><th>降水</th><th>气压</th></tr>
            </thead>
            <tbody>
              <tr v-for="(h, i) in hourlyFiltered" :key="i">
                <td>{{ fmtIso(h.forecastTime) }}</td>
                <td>{{ h.condition?.text }}</td>
                <td>{{ round(h.temperature?.value) }}° / {{ round(h.feelsLike?.value) }}°</td>
                <td>{{ pct(h.humidity) }}%</td>
                <td>{{ compassZh(h.wind?.direction?.degree) }} {{ h.wind?.scale ?? '-' }}级</td>
                <td>{{ h.precipitation?.amount?.value ?? 0 }}mm ({{ pct(h.precipitation?.probability) }}%)</td>
                <td>{{ round(h.pressure?.value, 1) }}hPa</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 10天逐天预报 -->
      <section id="wt-sec-daily" class="wt-section">
        <div class="wt-sec-head">
          <h3><Icon name="calendar" :size="16" /> 逐天预报</h3>
          <span class="wt-sec-sub">共 {{ data.daily.length }} 天 · 点击展开昼/夜与天文详情</span>
        </div>
        <div class="daily-list">
          <div v-for="(d, i) in data.daily" :key="i" class="card day-card">
            <button class="day-main" @click="toggleDay(i)">
              <div class="day-date">
                <strong>{{ dayLabel(d.forecastStartTime, i) }}</strong>
                <span>{{ fmtShortDate(d.forecastStartTime) }}</span>
              </div>
              <div class="day-cond">
                <WeatherIcon :name="qweatherIcon(d.daytime?.condition?.code || d.condition?.code)" :size="26" color="var(--accent)" />
                <span>{{ d.daytime?.condition?.text || d.condition?.text }} / {{ d.nighttime?.condition?.text || '' }}</span>
              </div>
              <div class="day-temp">{{ round(d.temperatureMin?.value) }}° ~ {{ round(d.temperatureMax?.value) }}°</div>
              <Icon name="chevron-down" :size="15" :class="{ 'rot-180': expandedDays[i] }" />
            </button>
            <div v-if="expandedDays[i]" class="day-detail">
              <div class="day-part-grid">
                <div class="day-part">
                  <p class="dp-title">白天 · {{ round(d.daytime?.temperatureMin?.value) }}°~{{ round(d.daytime?.temperatureMax?.value) }}° · {{ d.daytime?.condition?.text }}</p>
                  <p>湿度 {{ pct(d.daytime?.humidity) }}% · 云量 {{ pct(d.daytime?.cloudCover) }}%</p>
                  <p>{{ compassZh(d.daytime?.wind?.direction?.degree) }}风 {{ d.daytime?.wind?.scale ?? '-' }}级（{{ round(d.daytime?.wind?.speed?.value, 1) }} m/s）</p>
                  <p>最大阵风 {{ round(d.daytime?.windGustMax?.value, 1) }} m/s · 降水量 {{ d.daytime?.precipitation?.amount?.value ?? 0 }} mm（概率 {{ pct(d.daytime?.precipitation?.probability) }}%）</p>
                </div>
                <div class="day-part">
                  <p class="dp-title">夜间 · {{ round(d.nighttime?.temperatureMin?.value) }}°~{{ round(d.nighttime?.temperatureMax?.value) }}° · {{ d.nighttime?.condition?.text }}</p>
                  <p>湿度 {{ pct(d.nighttime?.humidity) }}% · 云量 {{ pct(d.nighttime?.cloudCover) }}%</p>
                  <p>{{ compassZh(d.nighttime?.wind?.direction?.degree) }}风 {{ d.nighttime?.wind?.scale ?? '-' }}级（{{ round(d.nighttime?.wind?.speed?.value, 1) }} m/s）</p>
                  <p>最大阵风 {{ round(d.nighttime?.windGustMax?.value, 1) }} m/s · 降水量 {{ d.nighttime?.precipitation?.amount?.value ?? 0 }} mm（概率 {{ pct(d.nighttime?.precipitation?.probability) }}%）</p>
                </div>
              </div>
              <p class="day-extra-line">日均温 {{ round(d.temperatureAvg?.value, 1) }}°C · 紫外线最大指数 {{ d.uvIndexMax ?? '-' }} · 月相 {{ moonPhaseZh(d.astro?.moonPhase) }}</p>
              <p class="day-extra-line">日出 {{ fmtTime(d.astro?.sunrise) }} · 日落 {{ fmtTime(d.astro?.sunset) }} · 月升 {{ fmtTime(d.astro?.moonrise) }} · 月落 {{ fmtTime(d.astro?.moonset) }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- 空气质量 -->
      <section id="wt-sec-air" class="wt-section">
        <div class="wt-sec-head">
          <h3><Icon name="shield" :size="16" /> 空气质量</h3>
          <span class="wt-sec-sub">AQI 与 6 项污染物浓度</span>
        </div>
        <template v-if="data.airQuality">
          <div class="card aq-summary">
            <div class="aq-badge" :style="{ background: aqiColor(data) }">
              <strong>{{ primaryAqi?.aqi ?? '--' }}</strong>
              <span>{{ primaryAqi?.category || primaryAqi?.name }}</span>
            </div>
            <div class="aq-health">
              <p><b>{{ primaryAqi?.name }}：</b>{{ primaryAqi?.health?.effect || '—' }}</p>
              <p><b>一般人群：</b>{{ primaryAqi?.health?.advice?.generalPopulation || '—' }}</p>
              <p><b>敏感人群：</b>{{ primaryAqi?.health?.advice?.sensitivePopulation || '—' }}</p>
            </div>
          </div>
          <div class="pollutant-grid">
            <div v-for="p in data.airQuality.pollutants || []" :key="p.code" class="card pollutant-card">
              <div class="poll-top"><strong>{{ p.name }}</strong><span>{{ p.concentration?.value }} {{ p.concentration?.unit }}</span></div>
              <p class="poll-full">{{ p.fullName }}</p>
              <div class="poll-sub">
                <span v-for="s in p.subIndexes || []" :key="s.code">分指数 {{ s.aqiDisplay ?? s.aqi }}</span>
              </div>
            </div>
          </div>
        </template>
        <div v-else class="card wt-safe-card"><span>空气质量接口未返回数据</span></div>
      </section>

      <!-- 生活指数 -->
      <section id="wt-sec-indices" class="wt-section">
        <div class="wt-sec-head">
          <h3><Icon name="list" :size="16" /> 生活指数</h3>
          <span class="wt-sec-sub">{{ data.indices.length }} 项 · 更新于 {{ fmtIso(data.indicesUpdateTime) }}</span>
        </div>
        <div class="indices-grid">
          <div v-for="idx in data.indices" :key="idx.type" class="card index-card">
            <div class="idx-top">
              <strong>
                <i
                  v-if="idxIcon(idx)"
                  class="metric-ico idx-ico"
                  :style="metricIconStyle(idxIcon(idx))"
                  aria-hidden="true"
                />
                {{ idx.name }}
              </strong>
              <span class="idx-level" :class="'lv-' + idx.level">{{ idx.category }}（{{ idx.level }}级）</span>
            </div>
            <p class="idx-text">{{ idx.text }}</p>
          </div>
        </div>
      </section>

      <!-- 天文与日月 -->
      <section id="wt-sec-astro" class="wt-section">
        <div class="wt-sec-head">
          <h3><Icon name="moon" :size="16" /> 今日日月天文</h3>
          <span class="wt-sec-sub">日出日落 · 曙暮光 · 月相</span>
        </div>
        <div class="metric-grid">
          <div v-for="a in astroMetrics" :key="a.label" class="card metric-item">
            <span class="metric-label">{{ a.label }}</span>
            <strong class="metric-value astro-val">{{ a.value }}</strong>
          </div>
        </div>
      </section>

      <!-- 原始 JSON 报文 -->
      <section id="wt-sec-raw" class="wt-section">
        <div class="wt-sec-head">
          <h3><Icon name="file" :size="16" /> 接口原始报文</h3>
          <span class="wt-sec-sub">完整未裁剪 JSON 字段</span>
        </div>
        <div class="wt-sub-chips">
          <button v-for="t in rawTabs" :key="t.key" class="chip" :class="{ active: activeRaw === t.key }" @click="activeRaw = t.key">{{ t.label }}</button>
        </div>
        <pre class="raw-json-box">{{ formattedActiveRaw }}</pre>
      </section>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import Icon from '../Icon.vue'
import WeatherIcon from '../WeatherIcon.vue'
import { metricIconSrc } from '../../services/weatherIcons.js'
import { useSettings } from '../../composables/useSettings.js'
import { useToast } from '../../composables/useToast.js'
import {
  fetchWeatherFull, searchCities, qweatherIcon, WEATHER_REFRESH_INTERVAL,
} from '../../services/weather.js'

const props = defineProps({ payload: { type: Object, default: null } })
const { settings } = useSettings()
const { toast } = useToast()

const data = ref(null)
const loading = ref(false)
const error = ref('')
const lastRefreshAt = ref(Date.now())
const nowTick = ref(Date.now())
const hourlyCount = ref(24)
const expandedDays = ref({ 0: true })
const activeRaw = ref('current')
const activeSection = ref('overview')
let refreshTimer = null
let tickTimer = null

const cityOpen = ref(false)
const cityInput = ref('')
const citySearching = ref(false)
const cityResults = ref([])
const cityMsg = ref('')
const hotCities = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '西安', '南京', '重庆', '哈尔滨', '三亚']

const cityLabel = computed(() => data.value?.city || settings.weather.city || '当前位置')
const heroTime = computed(() => fmtTime(data.value?.validTime))
const countdownText = computed(() => {
  const remain = Math.max(0, WEATHER_REFRESH_INTERVAL - (nowTick.value - lastRefreshAt.value))
  const s = Math.ceil(remain / 1000)
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
})

const navSections = [
  { key: 'overview', label: '概览' },
  { key: 'alerts', label: '预警' },
  { key: 'current', label: '实时指标' },
  { key: 'hourly', label: '逐小时' },
  { key: 'daily', label: '逐天预报' },
  { key: 'air', label: '空气质量' },
  { key: 'indices', label: '生活指数' },
  { key: 'astro', label: '天文' },
  { key: 'raw', label: '原始报文' },
]

const ERROR_LABELS = { daily: '逐天预报', hourly: '逐小时预报', airQuality: '空气质量', indices: '生活指数', weatherAlert: '天气预警' }
const partialErrors = computed(() => {
  if (!data.value) return []
  return Object.entries(data.value.errors || {}).map(([k, v]) => ({ key: k, label: ERROR_LABELS[k] || k, msg: v }))
})

const currentMetrics = computed(() => {
  const c = data.value?.current
  if (!c) return []
  return [
    { label: '气温', value: round(c.temperature?.value, 1), unit: '°C', metric: 'temperature' },
    { label: '体感温度', value: round(c.feelsLike?.value, 1), unit: '°C', metric: 'temperature' },
    { label: '露点温度', value: round(c.dewPoint?.value, 1), unit: '°C' },
    { label: '相对湿度', value: pct(c.humidity), unit: '%', metric: 'humidity' },
    { label: '风向', value: compassZh(c.wind?.direction?.degree), sub: (c.wind?.direction?.degree ?? '-') + '° ' + (c.wind?.direction?.compass || ''), metric: 'southerly' },
    { label: '风速', value: round(c.wind?.speed?.value, 2), unit: c.wind?.speed?.unit || 'm/s', metric: 'breeze' },
    { label: '风力等级', value: c.wind?.scale ?? '-', unit: '级', metric: 'breeze' },
    { label: '阵风风速', value: round(c.windGust?.value, 2), unit: c.windGust?.unit || 'm/s', metric: 'breeze' },
    { label: '海平面气压', value: round(c.pressure?.value, 1), unit: c.pressure?.unit || 'hPa' },
    { label: '能见度', value: round((Number(c.visibility?.value) || 0) / 1000, 2), unit: 'km', sub: (c.visibility?.value ?? '-') + ' m' },
    { label: '降水量', value: c.precipitation?.amount?.value ?? 0, unit: c.precipitation?.amount?.unit || 'mm' },
    { label: '降水强度', value: c.precipitation?.intensity?.value ?? 0, unit: c.precipitation?.intensity?.unit || 'mm/h' },
    { label: '云量', value: pct(c.cloudCover), unit: '%' },
    { label: '紫外线指数', value: c.uvIndex ?? '-', unit: '', metric: 'uv' },
    { label: '天气现象', value: c.condition?.text || '-', sub: '代码 ' + (c.condition?.code || '-') },
    { label: '数据有效时间', value: fmtTime(c.validTime), sub: c.validTime || '' },
  ]
})

/* MultiWeather 指标图标（白色 SVG，以 CSS mask 按强调色着色） */
function metricIconStyle(key) {
  const src = metricIconSrc(key)
  if (!src) return undefined
  const u = `url("${src}")`
  return {
    maskImage: u,
    WebkitMaskImage: u,
    maskPosition: 'center',
    WebkitMaskPosition: 'center',
    maskSize: 'contain',
    WebkitMaskSize: 'contain',
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
  }
}

/* 生活指数图标：运动 / 穿衣 / 紫外线 / 感冒，其余指数不配图标 */
function idxIcon(idx) {
  const s = `${idx?.type || ''} ${idx?.name || ''}`
  if (/sport|运动/i.test(s)) return 'sport'
  if (/dressing|cloth|穿衣/i.test(s)) return 'cloth'
  if (/uv|紫外线|防晒/i.test(s)) return 'uv'
  if (/cold|flu|感冒/i.test(s)) return 'cold'
  return ''
}

const primaryAqi = computed(() => {
  const list = data.value?.airQuality?.indexes || []
  return list.find((i) => i.code === 'cn-mee') || list[0] || null
})

const hourlyPreview = computed(() => (data.value?.hourly || []).slice(0, 24))
const hourlyFiltered = computed(() => (data.value?.hourly || []).slice(0, hourlyCount.value))

const astroMetrics = computed(() => {
  const a = data.value?.daily?.[0]?.astro
  if (!a) return []
  return [
    { label: '日出', value: fmtTime(a.sunrise) },
    { label: '日落', value: fmtTime(a.sunset) },
    { label: '太阳正午', value: fmtTime(a.solarNoon) },
    { label: '太阳子夜', value: fmtTime(a.solarMidnight) },
    { label: '民用晨光始', value: fmtTime(a.civilDawn) },
    { label: '民用昏影终', value: fmtTime(a.civilDusk) },
    { label: '航海晨光始', value: fmtTime(a.nauticalDawn) },
    { label: '航海昏影终', value: fmtTime(a.nauticalDusk) },
    { label: '天文晨光始', value: fmtTime(a.astronomicalDawn) },
    { label: '天文昏影终', value: fmtTime(a.astronomicalDusk) },
    { label: '月升', value: fmtTime(a.moonrise) },
    { label: '月落', value: fmtTime(a.moonset) },
    { label: '月亮上中天', value: fmtTime(a.moonTransit) },
    { label: '月亮下中天', value: fmtTime(a.moonUnderfoot) },
    { label: '月相', value: moonPhaseZh(a.moonPhase) },
  ]
})

const rawTabs = [
  { key: 'current', label: '实时天气' },
  { key: 'daily', label: '逐天预报' },
  { key: 'hourly', label: '逐小时预报' },
  { key: 'airQuality', label: '空气质量' },
  { key: 'indices', label: '生活指数' },
  { key: 'weatherAlert', label: '天气预警' },
]
const formattedActiveRaw = computed(() => {
  const raw = data.value?.raw?.[activeRaw.value]
  return raw ? JSON.stringify(raw, null, 2) : '该接口未返回数据'
})

function round(v, digits = 0) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '-'
  return Number(Number(v).toFixed(digits))
}
function pct(v) {
  const n = Number(v || 0)
  return Math.round(n <= 1 ? n * 100 : n)
}
/**
 * 和风 v1 接口的时间串有两种形态：
 * - localTime=true 的实况/预报接口返回「无时区标识」的本地时间，直接截取即可；
 * - 预警等接口返回带 Z 或 ±08:00 的绝对时间，必须换算到本机时区，否则会按 UTC 显示。
 */
function isoToLocalDate(iso) {
  const s = String(iso || '')
  if (!s.includes('T') || !/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}
const pad2 = (n) => String(n).padStart(2, '0')
function fmtTime(iso) {
  if (!iso) return '--:--'
  const local = isoToLocalDate(iso)
  if (local) return pad2(local.getHours()) + ':' + pad2(local.getMinutes())
  const s = String(iso)
  if (s.includes('T')) return s.slice(11, 16)
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes())
}
function fmtIso(iso) {
  if (!iso) return '--'
  const local = isoToLocalDate(iso)
  if (local) return pad2(local.getMonth() + 1) + '-' + pad2(local.getDate()) + ' ' + pad2(local.getHours()) + ':' + pad2(local.getMinutes())
  const s = String(iso)
  if (s.includes('T') && s.length >= 16) return s.slice(5, 10) + ' ' + s.slice(11, 16)
  return s
}
function fmtShortDate(iso) {
  if (!iso) return ''
  const local = isoToLocalDate(iso)
  if (local) return pad2(local.getMonth() + 1) + '-' + pad2(local.getDate())
  return String(iso).slice(5, 10)
}
function fmtClock(ts) {
  const d = new Date(ts)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0')
}
function compassZh(deg) {
  if (deg === null || deg === undefined || Number.isNaN(Number(deg))) return '静风'
  const names = ['北风', '北东北风', '东北风', '东东北风', '东风', '东东南风', '东南风', '南东南风', '南风', '南西南风', '西南风', '西西南风', '西风', '西西北风', '西北风', '北西北风']
  return names[Math.round(Number(deg) / 22.5) % 16]
}
function moonPhaseZh(code) {
  const map = {
    'new-moon': '新月（朔）', 'waxing-crescent': '娥眉月', 'first-quarter': '上弦月',
    'waxing-gibbous': '盈凸月', 'full-moon': '满月（望）', 'waning-gibbous': '亏凸月',
    'last-quarter': '下弦月', 'waning-crescent': '残月',
  }
  return map[code] || code || '-'
}
function dayLabel(iso, i) {
  if (i === 0) return '今天'
  if (i === 1) return '明天'
  if (i === 2) return '后天'
  const d = new Date(String(iso))
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()] || ''
}
function aqiColor(d) {
  const c = d?.airQuality?.indexes?.find((i) => i.code === 'cn-mee')?.color || d?.airQuality?.indexes?.[0]?.color
  if (c && c.red != null) return `rgba(${c.red}, ${c.green}, ${c.blue}, 0.92)`
  return '#22b14c'
}
function alertColor(a) {
  const map = { blue: '#2563eb', yellow: '#d97706', orange: '#ea580c', red: '#dc2626' }
  return map[a?.color?.code] || (a?.color?.blue != null ? `rgb(${a.color.red},${a.color.green},${a.color.blue})` : '#ea580c')
}

async function loadData(force = false) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    data.value = await fetchWeatherFull({
      city: settings.weather.city,
      lat: settings.weather.lat,
      lon: settings.weather.lon,
      force,
    })
    lastRefreshAt.value = Date.now()
  } catch (e) {
    error.value = e?.message || '天气数据获取失败'
  } finally {
    loading.value = false
  }
}
function resetAutoTimer() {
  if (refreshTimer) clearInterval(refreshTimer)
  refreshTimer = setInterval(() => loadData(true), WEATHER_REFRESH_INTERVAL)
}
function manualRefresh() {
  resetAutoTimer()
  loadData(true)
}

function toggleDay(i) {
  expandedDays.value[i] = !expandedDays.value[i]
}

function jumpTo(key) {
  activeSection.value = key
  const el = document.getElementById('wt-sec-' + key)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function toggleCityPanel() {
  cityOpen.value = !cityOpen.value
  if (cityOpen.value) cityInput.value = settings.weather.city || ''
}

async function queryCities() {
  const q = cityInput.value.trim()
  if (!q || citySearching.value) return
  citySearching.value = true
  cityMsg.value = ''
  try {
    cityResults.value = await searchCities(q)
    if (!cityResults.value.length) cityMsg.value = '未找到「' + q + '」相关城市'
    else if (cityResults.value.length === 1) await applyCityObj(cityResults.value[0])
  } catch (e) {
    cityMsg.value = e?.message || '城市查询失败'
  } finally {
    citySearching.value = false
  }
}
async function quickCity(name) {
  cityInput.value = name
  await queryCities()
}
async function applyCityObj(found) {
  settings.weather.city = found.city
  settings.weather.locationId = found.id || ''
  settings.weather.lat = found.lat
  settings.weather.lon = found.lon
  cityOpen.value = false
  cityResults.value = []
  resetAutoTimer()
  await loadData(true)
  toast('天气已切换至 ' + (found.fullName || found.city), 'success')
}
function locateMe() {
  if (!navigator.geolocation) { cityMsg.value = '当前环境不支持浏览器定位'; return }
  citySearching.value = true
  cityMsg.value = '正在定位…'
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      citySearching.value = false
      cityMsg.value = ''
      await applyCityObj({ city: '当前位置', lat: pos.coords.latitude, lon: pos.coords.longitude, fullName: '定位位置' })
    },
    () => { citySearching.value = false; cityMsg.value = '定位被拒绝或超时，请直接搜索城市名' },
    { timeout: 10000 },
  )
}

watch(() => props.payload?.city, (c) => { if (c) cityInput.value = c })

onMounted(() => {
  if (props.payload?.city && props.payload.city !== settings.weather.city) {
    cityInput.value = props.payload.city
    queryCities()
  } else {
    loadData()
  }
  resetAutoTimer()
  tickTimer = setInterval(() => { nowTick.value = Date.now() }, 1000)
})

onBeforeUnmount(() => {
  if (refreshTimer) clearInterval(refreshTimer)
  if (tickTimer) clearInterval(tickTimer)
})
</script>

<style scoped>
.weather-tool { display: flex; flex-direction: column; gap: 12px; color: var(--text-1); }
.wt-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.city-btn { display: inline-flex; align-items: center; gap: var(--gap-icon); height: var(--ctl-lg); padding: 0 var(--g3); border-radius: var(--r-pill); background: var(--fill-1); color: var(--text-1); font-size: var(--t-callout); font-weight: var(--fw-semibold); cursor: pointer; }
.city-btn-name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wt-refresh-box { display: flex; align-items: center; gap: 8px; }
.auto-refresh-tip { font-size: var(--fs-sm); color: var(--text-2); }
.wt-refresh-btn { height: var(--ctl-lg); padding: 0 var(--g3); font-size: var(--t-footnote); display: inline-flex; align-items: center; gap: var(--g1); }
.spinning { animation: wtSpin 1.2s linear infinite; }
@keyframes wtSpin { to { transform: rotate(360deg); } }

.city-panel { padding: var(--g3); display: flex; flex-direction: column; gap: var(--g3); }
.city-search-row { display: flex; gap: var(--g2); }
.city-search-row .form-input { flex: 1; min-width: 0; }
.city-search-row .btn { padding: 0 var(--g3); font-size: var(--t-footnote); flex: none; }
.hot-cities { display: flex; flex-wrap: wrap; gap: var(--g2); }
.city-results { max-height: 176px; overflow-y: auto; display: flex; flex-direction: column; gap: var(--g1); }
.city-result-item { display: flex; align-items: center; justify-content: space-between; padding: var(--g2) var(--g3); border-radius: var(--r-lg); background: var(--fill-1); cursor: pointer; text-align: left; color: var(--text-1); }
.cr-name { font-size: var(--t-callout); font-weight: var(--fw-semibold); }
.cr-coord { font-size: var(--fs-sm); color: var(--text-3); }
.city-msg { margin: 0; font-size: var(--t-footnote); color: var(--orange); }

.wt-state-box { padding: var(--g8) var(--g5); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--g3); font-size: var(--t-callout); color: var(--text-2); text-align: center; }
.err-text { margin: 0; color: var(--red); line-height: 1.5; }

.wt-nav-chips { display: flex; gap: var(--g2); overflow-x: auto; padding-bottom: var(--gh); scrollbar-width: none; position: sticky; top: calc(var(--g4) * -1); z-index: 3; background: var(--window-tint-1); padding-top: var(--g2); margin-top: calc(var(--g2) * -1); }
.wt-nav-chips::-webkit-scrollbar { display: none; }
.wt-nav-chips .chip { flex: none; display: inline-flex; align-items: center; gap: var(--gap-icon-sm); cursor: pointer; }
.nav-badge { font-style: normal; background: var(--red); color: #fff; font-size: var(--t-caption); line-height: var(--lh-caption); border-radius: var(--r-pill); padding: 0 var(--g1); }

.wt-hero { border-radius: var(--r-3xl); padding: var(--g5) var(--g5) var(--g4); background: linear-gradient(135deg, #0a84ff, #30b0c7); color: #fff; box-shadow: 0 12px 28px rgba(10, 132, 255, 0.28); }
.wt-hero-top { display: flex; align-items: flex-start; justify-content: space-between; }
.wt-hero-city { margin: 0 0 var(--g2); font-size: var(--t-callout); opacity: 0.92; font-weight: var(--fw-semibold); }
.wt-hero-temp-row { display: flex; align-items: center; gap: var(--g4); }
.wt-big-temp { font-size: 58px; line-height: 1; font-weight: 800; letter-spacing: -2px; }
.wt-cond-col { display: flex; flex-direction: column; gap: var(--g1); }
.wt-cond-col strong { font-size: 19px; }
.wt-cond-col span { font-size: var(--fs-lg); opacity: 0.92; }
.wt-hero-sub { margin: var(--g3) 0 0; font-size: var(--t-footnote); opacity: 0.92; }
.wt-hero-right { display: flex; flex-direction: column; align-items: center; gap: var(--g3); }
.aqi-pill { font-size: var(--t-footnote); font-weight: var(--fw-bold); padding: var(--gh) var(--g3); border-radius: var(--r-pill); color: #fff; }
.wt-hero-meta { margin-top: var(--g4); padding-top: var(--g3); border-top: 1px solid rgba(255,255,255,0.24); display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--g2); font-size: var(--t-footnote); opacity: 0.95; }
.wt-hero-meta a { color: #fff; text-decoration: underline; }

.wt-error-banner { display: flex; gap: var(--g2); align-items: flex-start; padding: var(--g3); border-radius: var(--r-xl); background: rgba(255, 159, 10, 0.12); color: var(--text-1); font-size: var(--t-footnote); line-height: var(--lh-footnote); }
.wt-error-banner p { margin: 2px 0 0; color: var(--text-2); }

.wt-section { scroll-margin-top: 44px; display: flex; flex-direction: column; gap: var(--g3); }
.wt-sec-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 4px; }
.wt-sec-head h3 { margin: 0; font-size: var(--t-title3); line-height: var(--lh-title3); font-weight: var(--fw-semibold); display: flex; align-items: center; gap: var(--gap-icon); }
.wt-sec-sub { font-size: var(--fs-sm); color: var(--text-3); text-align: right; }
.wt-sub-chips { display: flex; gap: var(--g2); flex-wrap: wrap; }

.wt-safe-card { padding: var(--g3) var(--g4); display: flex; align-items: center; gap: var(--g2); font-size: var(--t-callout); color: var(--text-2); }
.wt-alert-card { padding: var(--g4); border-left: 4px solid var(--orange); display: flex; flex-direction: column; gap: var(--g3); }
.alert-head { display: flex; align-items: center; gap: var(--g2); flex-wrap: wrap; }
.alert-head strong { font-size: var(--t-body); }
.alert-tag { color: #fff; font-size: var(--t-caption); line-height: var(--lh-caption); font-weight: var(--fw-bold); padding: var(--gh) var(--g2); border-radius: var(--r-sm); }
.alert-meta { margin: 0; font-size: var(--fs-sm); color: var(--text-3); }
.alert-body { margin: var(--gh) 0 0; font-size: var(--t-body); line-height: var(--lh-body); color: var(--text-1); }
.alert-extra { font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2); background: var(--fill-1); padding: var(--g2) var(--g3); border-radius: var(--r-lg); }
.pre-line { white-space: pre-line; }

.metric-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.metric-item { padding: var(--g3); display: flex; flex-direction: column; gap: var(--g1); min-width: 0; }
.metric-label { display: flex; align-items: center; gap: var(--gap-icon-sm); font-size: var(--t-footnote); color: var(--text-3); }
.metric-ico {
  display: inline-block;
  flex: none;
  width: 14px;
  height: 14px;
  background: var(--accent);
  opacity: 0.9;
}
.idx-ico { width: 16px; height: 16px; }
.idx-top strong { display: inline-flex; align-items: center; gap: 6px; }
.metric-value { font-size: var(--fs-2xl); font-weight: 700; word-break: break-all; }
.metric-value small { font-size: var(--t-caption); font-weight: var(--fw-medium); margin-left: var(--gh); color: var(--text-3); }
.metric-sub { font-size: var(--fs-xs); color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.astro-val { font-size: var(--fs-xl); }

.hour-strip { display: flex; gap: 8px; overflow-x: auto; padding: 2px 0 4px; }
.hour-card { flex: none; width: 78px; background: var(--card); border: 1px solid var(--glass-border); border-radius: var(--r-xl); padding: var(--g3) var(--g2); display: flex; flex-direction: column; align-items: center; gap: var(--g1); }
.hour-time { font-size: var(--fs-sm); color: var(--text-3); }
.hour-temp { font-size: var(--fs-2xl); }
.hour-cond { font-size: var(--fs-sm); font-weight: 600; }
.hour-extra { font-size: var(--fs-xs); color: var(--text-2); }

.table-wrap { max-height: 300px; overflow: auto; }
.wt-table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
.wt-table th { position: sticky; top: 0; background: var(--card-solid); color: var(--text-2); font-weight: 600; text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--line); white-space: nowrap; }
.wt-table td { padding: var(--g2); border-bottom: 1px solid var(--line); color: var(--text-1); white-space: nowrap; }

.daily-list { display: flex; flex-direction: column; gap: 8px; }
.day-card { overflow: hidden; }
.day-main { width: 100%; display: flex; align-items: center; gap: var(--g3); padding: var(--g3) var(--g4); background: transparent; color: var(--text-1); text-align: left; cursor: pointer; }
.day-date { width: 56px; flex: none; display: flex; flex-direction: column; gap: var(--gh); }
.day-date strong { font-size: var(--fs-lg); }
.day-date span { font-size: var(--fs-sm); color: var(--text-3); }
.day-cond { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--gap-icon); font-size: var(--t-footnote); }
.day-temp { font-size: var(--fs-lg); font-weight: 700; white-space: nowrap; }
.rot-180 { transform: rotate(180deg); }
.day-detail { padding: 0 var(--g4) var(--g3); border-top: 1px solid var(--line); }
.day-part-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--g2); margin-top: var(--g3); }
.day-part { background: var(--fill-1); border-radius: var(--r-lg); padding: var(--g3); font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2); }
.day-part p { margin: var(--gh) 0; }
.dp-title { font-weight: 700; color: var(--text-1); }
.day-extra-line { margin: 8px 0 0; font-size: var(--fs-sm); color: var(--text-2); }

.aq-summary { padding: var(--g4); display: flex; gap: var(--g4); align-items: center; }
.aq-badge { flex: none; width: 80px; height: 80px; border-radius: var(--r-3xl); color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.aq-badge strong { font-size: var(--fs-5xl); line-height: 1.1; }
.aq-badge span { font-size: var(--t-footnote); margin-top: var(--gh); }
.aq-health { flex: 1; min-width: 0; font-size: var(--fs-md); line-height: 1.6; color: var(--text-2); }
.aq-health p { margin: 0; }

.pollutant-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pollutant-card { padding: var(--g3); display: flex; flex-direction: column; gap: var(--g1); }
.poll-top { display: flex; flex-direction: column; gap: var(--gh); }
.poll-top strong { font-size: var(--fs-md); }
.poll-top span { font-size: var(--fs-lg); font-weight: 700; color: var(--accent); }
.poll-full { margin: 0; font-size: var(--fs-sm); color: var(--text-3); }
.poll-sub { font-size: var(--fs-xs); color: var(--text-2); }

.indices-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.index-card { padding: var(--g3); display: flex; flex-direction: column; gap: var(--g2); }
.idx-top { display: flex; align-items: center; justify-content: space-between; gap: var(--gap-icon); flex-wrap: wrap; }
.idx-top strong { font-size: var(--fs-lg); }
.idx-level { font-size: var(--t-footnote); font-weight: var(--fw-medium); padding: var(--gh) var(--g2); border-radius: var(--r-pill); background: var(--fill-1); color: var(--text-2); }
.idx-level.lv-1 { background: rgba(48, 209, 88, 0.15); color: #1ea846; }
.idx-level.lv-2 { background: rgba(10, 132, 255, 0.14); color: var(--accent); }
.idx-level.lv-3 { background: rgba(255, 159, 10, 0.16); color: #d97706; }
.idx-level.lv-4, .idx-level.lv-5 { background: rgba(255, 59, 48, 0.14); color: var(--red); }
.idx-text { margin: 0; font-size: var(--fs-sm); line-height: 1.55; color: var(--text-2); }

.raw-json-box { margin: 0; max-height: 320px; overflow: auto; background: rgba(20, 24, 35, 0.92); color: #d6e4ff; font-size: var(--t-footnote); line-height: 1.5; padding: var(--g3); border-radius: var(--r-xl); white-space: pre; font-family: var(--font-sans); }

@media (max-width: 560px) {
  .metric-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .indices-grid { grid-template-columns: 1fr; }
}
</style>
