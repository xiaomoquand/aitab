import { ref, computed, watch } from 'vue'

/* 考试日程：填写考试场次与各科考试时间，主页小组件自动显示最近的考试。
   数据保存在 localStorage（aitab-exam-schedule-v1），结构：
   exams: [{ id, name: '期末考试', subjects: [{ id, name: '语文', date: '2027-01-10', start: '08:30', end: '10:00' }] }]
   end 可为空（默认按 120 分钟估算结束时间）。 */

const STORE_KEY = 'aitab-exam-schedule-v1'
const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/* 常用科目时长预设（2027-01-02 用户要求）：科目或开始时间变化时自动补写结束时间 */
export const SUBJECT_DURATION_PRESETS = [
  { name: '语文', minutes: 150 },
  { name: '数学', minutes: 120 },
  { name: '英语', minutes: 120 },
  { name: '物理', minutes: 75 },
  { name: '化学', minutes: 75 },
  { name: '地理', minutes: 75 },
]
/* 便利开考时间点 */
export const START_TIME_PRESETS = [
  { label: '上午八点', value: '08:00' },
  { label: '上午九点', value: '09:00' },
  { label: '下午两点半', value: '14:30' },
  { label: '下午三点', value: '15:00' },
]
/* 科目名匹配预设（包含即命中，如「高中语文」→150 分钟）；无匹配返回 0 */
export function presetDurationFor(name) {
  const n = String(name || '')
  if (!n.trim()) return 0
  const p = SUBJECT_DURATION_PRESETS.find((x) => n.includes(x.name))
  return p ? p.minutes : 0
}
/* HH:MM + N 分钟 → HH:MM（跨午夜自动回卷） */
export function addMinutes(start, minutes) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(start))
  if (!m) return ''
  const d = new Date(2000, 0, 1, Number(m[1]), Number(m[2]) + Math.round(minutes))
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

function normalizeExam(raw) {
  if (!raw || typeof raw !== 'object') return null
  const name = String(raw.name || '').trim().slice(0, 30) || '未命名场次'
  const subjects = Array.isArray(raw.subjects)
    ? raw.subjects
        .map((s) => {
          if (!s || typeof s !== 'object') return null
          const date = /^\d{4}-\d{2}-\d{2}$/.test(String(s.date)) ? String(s.date) : ''
          if (!date) return null
          return {
            id: String(s.id || uid()),
            name: String(s.name || '').trim().slice(0, 20) || '科目',
            date,
            start: /^\d{2}:\d{2}$/.test(String(s.start)) ? String(s.start) : '08:00',
            end: /^\d{2}:\d{2}$/.test(String(s.end)) ? String(s.end) : '',
          }
        })
        .filter(Boolean)
    : []
  return { id: String(raw.id || uid()), name, subjects }
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
    if (Array.isArray(raw)) return raw.map(normalizeExam).filter(Boolean)
  } catch {}
  return []
}

const exams = ref(load())
watch(
  exams,
  () => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(exams.value))
    } catch {}
  },
  { deep: true },
)

/* 共享「当前时间」滴答：每 30 秒更新一次，驱动倒计时/状态自动刷新 */
const nowMs = ref(Date.now())
let tickTimer = null
function ensureTick() {
  if (tickTimer) return
  tickTimer = setInterval(() => { nowMs.value = Date.now() }, 30000)
}
ensureTick()

export function subjectStart(s) {
  return new Date(`${s.date}T${s.start || '00:00'}:00`)
}

export function subjectEnd(s) {
  const start = subjectStart(s)
  if (s.end) {
    const end = new Date(`${s.date}T${s.end}:00`)
    if (end > start) return end
  }
  // 结束时间未填时按科目时长预设估算（语文 150 / 数学英语 120 / 物理化学生物地理等 75），其余默认 120
  const minutes = presetDurationFor(s.name) || 120
  return new Date(start.getTime() + minutes * 60000)
}

export function subjectStatus(s, now = nowMs.value) {
  const t = now
  if (t < subjectStart(s).getTime()) return 'upcoming'
  if (t <= subjectEnd(s).getTime()) return 'ongoing'
  return 'done'
}

export function daysUntil(s, now = nowMs.value) {
  const a = new Date(s.date + 'T00:00:00')
  const b = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate())
  return Math.round((a - b) / 86400000)
}

export function fmtDate(s) {
  const d = new Date(s.date + 'T00:00:00')
  return `${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAY[d.getDay()]}`
}

export function fmtTime(s) {
  return s.end ? `${s.start}–${s.end}` : s.start
}

/* 距离描述：今天 / 明天 / N 天后（N>=2） */
export function daysLabel(s, now = nowMs.value) {
  const n = daysUntil(s, now)
  if (n <= 0) return '今天'
  if (n === 1) return '明天'
  return `${n} 天后`
}

/* ---------- 增删改 ---------- */
function addExam(name = '') {
  const exam = { id: uid(), name: String(name).trim().slice(0, 30) || '新场次', subjects: [] }
  exams.value.push(exam)
  return exam
}
function removeExam(id) {
  exams.value = exams.value.filter((e) => e.id !== id)
}
function renameExam(id, name) {
  const e = exams.value.find((x) => x.id === id)
  if (e) e.name = String(name).trim().slice(0, 30) || '未命名场次'
}
function addSubject(examId, data = {}) {
  const e = exams.value.find((x) => x.id === examId)
  if (!e) return null
  const today = new Date()
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  // 默认开始时间：下一个整点（比固定 08:00 更贴近实际使用）
  const nh = new Date(Date.now() + 3600000)
  const defaultStart = `${String(Math.min(nh.getHours(), 23)).padStart(2, '0')}:00`
  const s = {
    id: uid(),
    name: String(data.name || '').trim().slice(0, 20) || '科目',
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(data.date)) ? data.date : iso,
    start: /^\d{2}:\d{2}$/.test(String(data.start)) ? data.start : defaultStart,
    end: /^\d{2}:\d{2}$/.test(String(data.end)) ? data.end : '',
  }
  e.subjects.push(s)
  return s
}
function removeSubject(examId, subjectId) {
  const e = exams.value.find((x) => x.id === examId)
  if (e) e.subjects = e.subjects.filter((s) => s.id !== subjectId)
}
function updateSubject(examId, subjectId, patch) {
  const e = exams.value.find((x) => x.id === examId)
  const s = e?.subjects.find((x) => x.id === subjectId)
  if (!s || !patch || typeof patch !== 'object') return
  if (patch.name !== undefined) s.name = String(patch.name).trim().slice(0, 20) || '科目'
  if (patch.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(patch.date))) s.date = patch.date
  if (patch.start !== undefined && /^\d{2}:\d{2}$/.test(String(patch.start))) s.start = patch.start
  if (patch.end !== undefined) s.end = /^\d{2}:\d{2}$/.test(String(patch.end)) ? patch.end : ''
  // 自动补写结束时间（2027-01-02 用户要求）：科目命中时长预设时，改科目名或改开始时间都按预设重算结束时间
  const minutes = presetDurationFor(s.name)
  if (minutes && s.start && (patch.name !== undefined || patch.start !== undefined)) {
    s.end = addMinutes(s.start, minutes)
  }
}

/* ---------- 派生数据 ---------- */
const allSubjects = computed(() =>
  exams.value.flatMap((e) => e.subjects.map((s) => ({ ...s, examId: e.id, examName: e.name }))),
)
const upcomingSubjects = computed(() => {
  const now = nowMs.value
  return allSubjects.value
    .filter((s) => subjectEnd(s).getTime() > now)
    .sort((a, b) => subjectStart(a) - subjectStart(b))
})
const nextSubject = computed(() => upcomingSubjects.value[0] || null)
const todaySubjects = computed(() => {
  const now = new Date(nowMs.value)
  const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return allSubjects.value
    .filter((s) => s.date === iso && subjectStatus(s) !== 'done')
    .sort((a, b) => subjectStart(a) - subjectStart(b))
})
const totalSubjectCount = computed(() => allSubjects.value.length)

export function useExamSchedule() {
  return {
    exams,
    nowMs,
    allSubjects,
    upcomingSubjects,
    nextSubject,
    todaySubjects,
    totalSubjectCount,
    addExam,
    removeExam,
    renameExam,
    addSubject,
    removeSubject,
    updateSubject,
    subjectStatus,
    daysUntil,
    daysLabel,
    fmtDate,
    fmtTime,
  }
}
