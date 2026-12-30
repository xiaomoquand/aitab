import { ref, computed, watch, onMounted, onUnmounted } from 'vue'

const STORE_KEY = 'aitab-schedule-v1'
export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri']
export const DAY_LABELS = ['周一', '周二', '周三', '周四', '周五']

export const PERIOD_TIMES = [
  { start: '08:20', end: '09:00' },
  { start: '09:10', end: '09:50' },
  { start: '10:10', end: '10:50' },
  { start: '11:00', end: '11:40' },
  { start: '14:00', end: '14:40' },
  { start: '14:50', end: '15:30' },
  { start: '15:40', end: '16:20' },
  { start: '16:30', end: '17:10' },
]

const DEFAULT_SCHEDULE = {
  mon: ['语文', '数学', '英语', '体育', '音乐', '美术', '语文', '自习'],
  tue: ['数学', '语文', '英语', '科学', '体育', '道法', '数学', '自习'],
  wed: ['语文', '数学', '英语', '音乐', '科学', '体育', '美术', '社团'],
  thu: ['数学', '语文', '英语', '劳动', '体育', '科学', '英语', '自习'],
  fri: ['语文', '数学', '音乐', '道法', '体育', '班会', '阅读', '社团'],
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
    if (raw && DAY_KEYS.every((k) => Array.isArray(raw[k]))) {
      return { ...raw }
    }
  } catch {}
  return JSON.parse(JSON.stringify(DEFAULT_SCHEDULE))
}

const schedule = ref(load())
watch(schedule, (v) => {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(v)) } catch {}
}, { deep: true })

const nowTick = ref(new Date())
let t = null
onMountedSafe()
function onMountedSafe() {
  // 全局共享一次秒级/分钟级轮询
  if (!t) t = setInterval(() => { nowTick.value = new Date() }, 15000)
}

const COURSE_COLORS = {
  语文: '#ff6b6b', 数学: '#0a84ff', 英语: '#bf5af2', 体育: '#30d158', 音乐: '#ff375f',
  美术: '#ff9f0a', 科学: '#14b8a6', 道法: '#8e8e93', 劳动: '#b7791f', 班会: '#5e5ce6',
  阅读: '#0ea5e9', 自习: '#64748b', 社团: '#ec4899',
}

function courseColor(name) {
  return COURSE_COLORS[name] || '#0a84ff'
}

const currentInfo = computed(() => {
  const d = nowTick.value
  const jsDay = d.getDay()
  const dayIdx = jsDay >= 1 && jsDay <= 5 ? jsDay - 1 : -1
  const mins = d.getHours() * 60 + d.getMinutes()
  const list = dayIdx >= 0 ? (schedule.value[DAY_KEYS[dayIdx]] || []) : []
  let current = null
  let next = null
  if (dayIdx >= 0) {
    for (let i = 0; i < PERIOD_TIMES.length; i++) {
      const [sh, sm] = PERIOD_TIMES[i].start.split(':').map(Number)
      const [eh, em] = PERIOD_TIMES[i].end.split(':').map(Number)
      const s = sh * 60 + sm
      const e = eh * 60 + em
      if (mins >= s && mins < e) {
        current = { index: i, name: list[i] || '课程', ...PERIOD_TIMES[i], remainMin: e - mins }
      } else if (mins < s && !next) {
        next = { index: i, name: list[i] || '课程', ...PERIOD_TIMES[i], inMin: s - mins }
      }
    }
  }
  return { dayIdx, list, current, next }
})

function updateCourse(dayKey, index, name) {
  if (!schedule.value[dayKey]) return
  schedule.value[dayKey][index] = String(name || '').trim() || '自习'
}

function resetSchedule() {
  schedule.value = JSON.parse(JSON.stringify(DEFAULT_SCHEDULE))
}

export function useSchedule() {
  return { schedule, currentInfo, DAY_KEYS, DAY_LABELS, PERIOD_TIMES, courseColor, updateCourse, resetSchedule, nowTick }
}
