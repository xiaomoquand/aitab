import { reactive, computed, ref, watch } from 'vue'

/* 班级卫生轮值（移植自 class-duty-app「班级卫生轮值」）：
   - 按考号轮换值日小组：默认考号 1–42、排除 25（共 41 人），每组 4 人、最后一组 5 人，共 10 组
   - 每天自动前进一组，最后一组之后回到第 0 组；前 2 人擦黑板，其余公区
   - 轮换数据沿用原软件键名 class_duty_data_v2：{ currentGroup, lastDate }
   - 名单与分组设置单独存 aitab-class-duty-settings-v1（不影响原键数据） */

export const DUTY_ROTATION_KEY = 'class_duty_data_v2'
export const DUTY_SETTINGS_KEY = 'aitab-class-duty-settings-v1'

const DEFAULT_SETTINGS = {
  minId: 1,
  maxId: 42,
  exclude: [25],
  groupSize: 4,
  names: {}, // { '1': '张三' }
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六']

function todayStr(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function clampInt(v, min, max, fallback) {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

export function parseExclude(v) {
  const raw = Array.isArray(v) ? v : String(v ?? '').split(/[^\d]+/)
  const out = []
  for (const x of raw) {
    const n = Number(x)
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n)
  }
  return out
}

/** 姓名映射文本（每行「考号 姓名」）→ { 考号: 姓名 } */
export function parseNamesText(text) {
  const map = {}
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)[\s,，、:：=\-]+(.+)$/)
    if (m) {
      const name = m[2].trim().slice(0, 12)
      if (name) map[m[1]] = name
    }
  }
  return map
}

export function namesToText(map) {
  return Object.keys(map || {})
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => `${k} ${map[k]}`)
    .join('\n')
}

function loadRotation() {
  try {
    const raw = JSON.parse(localStorage.getItem(DUTY_ROTATION_KEY) || 'null')
    if (raw && typeof raw === 'object') {
      return {
        currentGroup: Number.isInteger(raw.currentGroup) ? raw.currentGroup : null,
        lastDate: typeof raw.lastDate === 'string' ? raw.lastDate : '',
      }
    }
  } catch {}
  return { currentGroup: null, lastDate: '' }
}

function loadSettings() {
  const base = { ...DEFAULT_SETTINGS, exclude: [...DEFAULT_SETTINGS.exclude], names: {} }
  try {
    const raw = JSON.parse(localStorage.getItem(DUTY_SETTINGS_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return base
    const minId = clampInt(raw.minId, 1, 999, base.minId)
    const maxId = clampInt(raw.maxId, minId, 999, Math.max(minId, base.maxId))
    const groupSize = clampInt(raw.groupSize, 2, 12, base.groupSize)
    const exclude = parseExclude(raw.exclude).filter((n) => n >= minId && n <= maxId)
    const names = {}
    if (raw.names && typeof raw.names === 'object') {
      for (const [k, v] of Object.entries(raw.names)) {
        if (/^\d+$/.test(k) && typeof v === 'string' && v.trim()) names[k] = v.trim().slice(0, 12)
      }
    }
    return { minId, maxId, exclude, groupSize, names }
  } catch {
    return base
  }
}

const rotation = reactive(loadRotation())
const settings = reactive(loadSettings())

watch(
  rotation,
  (v) => {
    try {
      localStorage.setItem(DUTY_ROTATION_KEY, JSON.stringify({ currentGroup: v.currentGroup, lastDate: v.lastDate }))
    } catch {}
  },
  { deep: true },
)
watch(
  settings,
  (v) => {
    try {
      localStorage.setItem(
        DUTY_SETTINGS_KEY,
        JSON.stringify({ minId: v.minId, maxId: v.maxId, exclude: v.exclude, groupSize: v.groupSize, names: v.names }),
      )
    } catch {}
  },
  { deep: true },
)

/* ---------- 名单与分组 ---------- */
const studentIds = computed(() => {
  const list = []
  const ex = new Set(settings.exclude)
  for (let i = settings.minId; i <= settings.maxId; i++) {
    if (!ex.has(i)) list.push(i)
  }
  return list
})

/* 分组：常规每组 groupSize 人；剩余不超过 groupSize + 1 时全部并入最后一组（41 = 9×4 + 5） */
const groups = computed(() => {
  const n = studentIds.value.length
  const size = Math.max(2, Number(settings.groupSize) || 4)
  const list = []
  let idx = 0
  while (idx < n) {
    const remaining = n - idx
    const s = remaining <= size + 1 ? remaining : size
    list.push({ start: idx, size: s })
    idx += s
  }
  return list
})

const groupCount = computed(() => groups.value.length)

/* ---------- 每日轮换 ---------- */
const todayKey = ref(todayStr())

function syncToToday() {
  const gc = groups.value.length
  if (!gc) return
  const today = todayKey.value
  if (rotation.lastDate !== today || !Number.isInteger(rotation.currentGroup)) {
    const g = Number.isInteger(rotation.currentGroup) ? (rotation.currentGroup + 1) % gc : 0
    rotation.currentGroup = g
    rotation.lastDate = today
  } else if (rotation.currentGroup >= gc || rotation.currentGroup < 0) {
    rotation.currentGroup = ((rotation.currentGroup % gc) + gc) % gc
  }
}
syncToToday()
watch(todayKey, syncToToday)
watch(groupCount, syncToToday)

let tickTimer = null
function ensureTick() {
  if (tickTimer || typeof window === 'undefined') return
  tickTimer = setInterval(() => {
    const t = todayStr()
    if (t !== todayKey.value) todayKey.value = t
  }, 30000)
}
ensureTick()

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === DUTY_ROTATION_KEY) {
      Object.assign(rotation, loadRotation())
      syncToToday()
    } else if (e.key === DUTY_SETTINGS_KEY) {
      Object.assign(settings, loadSettings())
    }
  })
}

const groupNo = computed(() => {
  const gc = groups.value.length
  if (!gc) return 1
  const g = Number.isInteger(rotation.currentGroup) ? rotation.currentGroup : 0
  return (((g % gc) + gc) % gc) + 1
})

function personAt(index) {
  const id = studentIds.value[index]
  if (id == null) return null
  const names = settings.names || {}
  return { id, no: String(id).padStart(2, '0'), name: names[id] || names[String(id)] || '' }
}

const members = computed(() => {
  const g = groups.value[groupNo.value - 1]
  if (!g) return []
  const out = []
  for (let k = 0; k < g.size; k++) {
    const p = personAt(g.start + k)
    if (p) out.push({ ...p, role: k < 2 ? 'board' : 'area' })
  }
  return out
})
const boardMembers = computed(() => members.value.filter((m) => m.role === 'board'))
const areaMembers = computed(() => members.value.filter((m) => m.role === 'area'))

const isLastGroup = computed(() => {
  const g = groups.value[groupNo.value - 1]
  return Boolean(g && g.size === Math.max(2, Number(settings.groupSize) || 4) + 1)
})
const skip25Hint = computed(() => {
  const g = groups.value[groupNo.value - 1]
  return Boolean(g && studentIds.value[g.start] === 26)
})

const groupList = computed(() =>
  groups.value.map((g, gi) => {
    const list = []
    for (let k = 0; k < g.size; k++) {
      const p = personAt(g.start + k)
      if (p) list.push({ ...p, role: k < 2 ? 'board' : 'area' })
    }
    return { no: gi + 1, size: g.size, members: list }
  }),
)

const dateText = computed(() => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayKey.value)
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 星期${WEEK[d.getDay()]}`
})
const shortDate = computed(() => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayKey.value)
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return `${Number(m[2])}月${Number(m[3])}日 周${WEEK[d.getDay()]}`
})

/* ---------- 操作 ---------- */
function shiftDuty(delta) {
  syncToToday()
  const gc = groups.value.length
  if (!gc) return
  const cur = Number.isInteger(rotation.currentGroup) ? rotation.currentGroup : 0
  rotation.currentGroup = (((cur + Number(delta || 0)) % gc) + gc) % gc
}

function resetDuty() {
  rotation.currentGroup = 0
  rotation.lastDate = todayKey.value
}

function updateSettings(patch = {}) {
  const minId = clampInt(patch.minId ?? settings.minId, 1, 999, settings.minId)
  const maxId = clampInt(patch.maxId ?? settings.maxId, minId, 999, Math.max(minId, settings.maxId))
  const groupSize = clampInt(patch.groupSize ?? settings.groupSize, 2, 12, settings.groupSize)
  const exclude = parseExclude(patch.exclude ?? settings.exclude).filter((n) => n >= minId && n <= maxId)
  settings.minId = minId
  settings.maxId = maxId
  settings.groupSize = groupSize
  settings.exclude = exclude
  if (patch.names && typeof patch.names === 'object') settings.names = patch.names
  syncToToday()
}

function resetSettings() {
  settings.minId = DEFAULT_SETTINGS.minId
  settings.maxId = DEFAULT_SETTINGS.maxId
  settings.exclude = [...DEFAULT_SETTINGS.exclude]
  settings.groupSize = DEFAULT_SETTINGS.groupSize
  settings.names = {}
  syncToToday()
}

export function useClassDuty() {
  return {
    rotation,
    settings,
    studentIds,
    groups,
    groupCount,
    groupNo,
    members,
    boardMembers,
    areaMembers,
    isLastGroup,
    skip25Hint,
    groupList,
    dateText,
    shortDate,
    shiftDuty,
    resetDuty,
    updateSettings,
    resetSettings,
  }
}
