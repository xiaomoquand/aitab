import { ref, computed, watch } from 'vue'
import { useSettings } from './useSettings.js'
import { shuffle } from '../services/random.js'

const DEFAULT_NAMES = [
  '王梓涵', '李明轩', '张雨桐', '刘子豪', '陈欣怡', '杨浩然', '赵诗涵', '黄俊杰', '周可欣', '吴宇轩',
  '徐若曦', '孙志强', '马思琪', '朱天佑', '胡佳琪', '郭子轩', '林晓彤', '何俊杰', '高雨欣', '罗一诺',
  '郑博文', '梁思琪', '谢明泽', '宋佳怡', '唐浩然', '许晴岚', '韩子墨', '冯诗琪', '邓宇辰', '曹嘉怡',
  '彭远航', '曾婉婷', '萧振华', '田甜', '董浩然', '袁梦琪', '潘越彬', '蒋依依', '蔡明轩', '余俊杰',
  '杜语嫣', '叶星辰', '程思远', '苏妙可', '魏子涵',
]

const STORE_KEY = 'aitab-rollcall-v1'

function defaultRoster() {
  return DEFAULT_NAMES.map((name, i) => ({ num: i + 1, name }))
}

function normalizeRange(raw, rosterList) {
  const fallbackMax = Math.max(1, ...rosterList.map((s) => s.num), rosterList.length)
  if (raw && raw.numRange && typeof raw.numRange === 'object') {
    const min = Math.max(1, Math.min(999, Math.round(Number(raw.numRange.min)) || 1))
    const max = Math.min(999, Math.max(min, Math.round(Number(raw.numRange.max)) || fallbackMax))
    return { min, max }
  }
  return { min: 1, max: fallbackMax }
}

function normalizeCounts(raw) {
  const out = {}
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      const num = Number(k)
      const n = Math.floor(Number(v))
      if (Number.isFinite(num) && num > 0 && Number.isFinite(n) && n > 0) out[num] = n
    }
  }
  return out
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
    if (raw && Array.isArray(raw.roster) && raw.roster.length) {
      const loaded = raw.roster.filter((s) => s && s.name).map((s, i) => ({ num: Number(s.num) || i + 1, name: String(s.name) }))
      // 2027-01-01 用户要求：默认就是学号模式。旧数据没有 numberOnlyTouched 标记的视为未动过开关，一律迁移为开
      const touched = raw.numberOnlyTouched === true
      return {
        roster: loaded,
        noRepeat: raw.noRepeat !== false,
        history: Array.isArray(raw.history) ? raw.history : [],
        numberOnly: touched ? raw.numberOnly === true : true,
        numRange: normalizeRange(raw, loaded),
        pickCounts: normalizeCounts(raw.pickCounts),
      }
    }
  } catch {}
  return {
    roster: defaultRoster(),
    noRepeat: true,
    history: [],
    numberOnly: true,
    numRange: { min: 1, max: DEFAULT_NAMES.length },
    pickCounts: {},
  }
}

const initial = loadState()
const roster = ref(initial.roster)
const noRepeat = ref(initial.noRepeat)
const history = ref(initial.history)
const lastPicked = ref([])
const numberOnly = ref(initial.numberOnly)
const numRange = ref(initial.numRange)
const pickCounts = ref(initial.pickCounts)

watch(
  [roster, noRepeat, history, numberOnly, numRange, pickCounts],
  () => {
    try {
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({
          roster: roster.value,
          noRepeat: noRepeat.value,
          history: history.value,
          numberOnly: numberOnly.value,
          numberOnlyTouched: true,
          numRange: numRange.value,
          pickCounts: pickCounts.value,
        }),
      )
    } catch {}
  },
  { deep: true },
)

function parseNames(text) {
  return String(text || '')
    .split(/[\n,，、;；\t\s]+/)
    .map((s) => s.trim())
    .map((s) => s.replace(/^\d+[.、号):：\s-]*/, '').trim())
    .filter((s) => s && s.length <= 20)
}

function setRosterFromText(text) {
  const names = parseNames(text)
  if (!names.length) return 0
  roster.value = names.map((name, i) => ({ num: i + 1, name }))
  history.value = []
  pickCounts.value = {}
  numRange.value = { min: 1, max: names.length }
  return names.length
}

function addStudent(name) {
  const clean = String(name || '').trim()
  if (!clean) return false
  const maxNum = roster.value.reduce((m, s) => Math.max(m, s.num), 0)
  roster.value.push({ num: maxNum + 1, name: clean })
  if (numRange.value.max === maxNum) numRange.value = { ...numRange.value, max: maxNum + 1 }
  return true
}

function removeStudent(num) {
  const oldMax = roster.value.reduce((m, s) => Math.max(m, s.num), 0)
  const rest = roster.value.filter((s) => s.num !== num)
  if (rest.length === roster.value.length) return
  // 重新编号后必须同步重映射历史记录、最近一次抽取结果与学号统计，否则旧学号会指向错误的学生
  const remap = new Map()
  rest.forEach((s, i) => remap.set(s.num, i + 1))
  roster.value = rest.map((s, i) => ({ num: i + 1, name: s.name }))
  history.value = history.value
    .filter((h) => remap.has(h.num))
    .map((h) => ({ ...h, num: remap.get(h.num) }))
  lastPicked.value = lastPicked.value
    .filter((s) => remap.has(s.num))
    .map((s) => ({ ...s, num: remap.get(s.num) }))
  const nextCounts = {}
  for (const [oldNum, count] of Object.entries(pickCounts.value)) {
    const mapped = remap.get(Number(oldNum))
    if (mapped) nextCounts[mapped] = (nextCounts[mapped] || 0) + count
  }
  pickCounts.value = nextCounts
  if (numRange.value.max === oldMax) numRange.value = { ...numRange.value, max: Math.max(numRange.value.min, rest.length) }
}

function restoreDefaultRoster() {
  roster.value = defaultRoster()
  history.value = []
  lastPicked.value = []
  pickCounts.value = {}
  numRange.value = { min: 1, max: DEFAULT_NAMES.length }
}

function resetHistory() {
  history.value = []
}

/**
 * 抽取 count 名学生（同步立即返回，供 AI 工具或按钮调用）。
 * 使用 crypto.getRandomValues 驱动的 Fisher–Yates 无偏洗牌，保证每个候选者被抽中概率相等。
 * 候选池受「只抽学号」与「学号范围」设置约束，每次抽中都会累计学号统计次数。
 */
function pickRandom(count = 1) {
  const all = pool.value
  const total = all.length
  if (!total) return { students: [], refilled: false }
  const n = Math.max(1, Math.min(Math.round(count) || 1, Math.min(20, total)))
  let refilled = false
  let candidates
  if (noRepeat.value) {
    const usedNums = new Set(history.value.map((h) => h.num))
    candidates = all.filter((s) => !usedNums.has(s.num))
    if (candidates.length === 0) {
      refilled = true
      candidates = [...all]
    } else if (candidates.length < n) {
      refilled = true
      const extra = all.filter((s) => candidates.every((p) => p.num !== s.num))
      candidates = [...candidates, ...shuffle(extra).slice(0, n - candidates.length)]
    }
  } else {
    candidates = [...all]
  }
  const picked = shuffle(candidates).slice(0, n)
  for (const p of picked) {
    history.value = [{ ...p, time: Date.now() }, ...history.value.filter((h) => h.num !== p.num)]
  }
  const nextCounts = { ...pickCounts.value }
  for (const p of picked) nextCounts[p.num] = (nextCounts[p.num] || 0) + 1
  pickCounts.value = nextCounts
  lastPicked.value = picked
  return { students: picked, refilled }
}

/* 当前可抽取的候选池：只抽学号时直接生成范围内的学号，否则按学号范围过滤名单 */
const pool = computed(() => {
  const min = Math.max(1, numRange.value.min)
  const max = Math.max(min, numRange.value.max)
  if (numberOnly.value) {
    const arr = []
    for (let n = min; n <= max; n++) arr.push({ num: n, name: '' })
    return arr
  }
  return roster.value.filter((s) => s.num >= min && s.num <= max)
})
const candidateCount = computed(() => pool.value.length)
const statsRows = computed(() => pool.value.map((s) => ({ num: s.num, name: s.name, count: pickCounts.value[s.num] || 0 })))
const totalDraws = computed(() => statsRows.value.reduce((sum, r) => sum + r.count, 0))

function setNumRange(minVal, maxVal) {
  const parse = (val, fallback) => {
    if (val === '' || val === null || val === undefined) return fallback
    const n = Math.round(Number(val))
    return Number.isFinite(n) ? n : fallback
  }
  let min = parse(minVal, numRange.value.min)
  let max = parse(maxVal, numRange.value.max)
  min = Math.max(1, Math.min(999, min))
  max = Math.max(1, Math.min(999, max))
  if (min > max) [min, max] = [max, min]
  numRange.value = { min, max }
  return numRange.value
}

function clearStats() {
  pickCounts.value = {}
}

export function useRollCall() {
  const { settings } = useSettings()
  const remainingCount = computed(() => pool.value.filter((s) => !history.value.some((h) => h.num === s.num)).length)
  const rosterText = computed(() => roster.value.map((s) => s.name).join('\n'))
  return {
    roster,
    noRepeat,
    history,
    lastPicked,
    numberOnly,
    numRange,
    pickCounts,
    pool,
    candidateCount,
    statsRows,
    totalDraws,
    remainingCount,
    rosterText,
    setNumRange,
    clearStats,
    className: computed({
      get: () => settings.className,
      set: (v) => { if (v && v.trim()) settings.className = v.trim() },
    }),
    setRosterFromText,
    addStudent,
    removeStudent,
    restoreDefaultRoster,
    resetHistory,
    pickRandom,
  }
}
