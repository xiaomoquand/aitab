import { reactive, computed, ref, watch } from 'vue'

/* 日期倒计时：工具页与主页小组件共享同一份状态，按本地日历日自动更新 */
const STORE_KEY = 'aitab-date-countdown-v1'
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function formatYmd(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function defaultTarget() {
  const d = new Date()
  d.setDate(d.getDate() + 30)
  return formatYmd(d)
}

export function parseYmd(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const date = new Date(y, mo - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null
  return date
}

function load() {
  const fallback = { event: '期末考试', date: defaultTarget(), showOnHome: true }
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return fallback
    const event = typeof raw.event === 'string' && raw.event.trim() ? raw.event.trim().slice(0, 24) : fallback.event
    let date = fallback.date
    if (raw.date === '') date = ''
    else if (typeof raw.date === 'string' && parseYmd(raw.date)) date = raw.date
    return { event, date, showOnHome: raw.showOnHome !== false }
  } catch {
    return fallback
  }
}

const state = reactive(load())
watch(
  state,
  (v) => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ event: v.event, date: v.date, showOnHome: v.showOnHome }))
    } catch {}
  },
  { deep: true },
)

const todayKey = ref(formatYmd(new Date()))
let tickTimer = null
function ensureTick() {
  if (tickTimer || typeof window === 'undefined') return
  tickTimer = setInterval(() => {
    const next = formatYmd(new Date())
    if (next !== todayKey.value) todayKey.value = next
  }, 30000)
}
ensureTick()

const targetDate = computed(() => parseYmd(state.date))
const eventName = computed(() => (state.event || '').trim() || '目标日')
const diffDays = computed(() => {
  const target = targetDate.value
  if (!target) return null
  const today = parseYmd(todayKey.value) || new Date()
  const a = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  const b = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.round((a - b) / 86400000)
})
const info = computed(() => {
  const days = diffDays.value
  if (days === null) return { mode: 'unset', number: null, unit: '', prefix: '', label: '未设置日期' }
  if (days > 0) return { mode: 'future', number: days, unit: '天', prefix: '还有', label: `还有 ${days} 天` }
  if (days === 0) return { mode: 'today', number: 0, unit: '天', prefix: '', label: '就是今天' }
  const n = Math.abs(days)
  return { mode: 'past', number: n, unit: '天', prefix: '已过去', label: `已过去 ${n} 天` }
})
const targetText = computed(() => {
  const d = targetDate.value
  if (!d) return ''
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
})
const targetShort = computed(() => {
  const d = targetDate.value
  if (!d) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
})
const weekday = computed(() => {
  const d = targetDate.value
  return d ? WEEKDAYS[d.getDay()] : ''
})

export function useDateCountdown() {
  return {
    state,
    info,
    eventName,
    diffDays,
    targetText,
    targetShort,
    weekday,
    todayKey,
    parseYmd,
    formatYmd,
  }
}
