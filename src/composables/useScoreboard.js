import { ref, computed, watch } from 'vue'

const STORE_KEY = 'aitab-scoreboard-v1'
const GROUP_COLORS = ['#0a84ff', '#ff9f0a', '#30d158', '#bf5af2', '#ff375f', '#64d2ff', '#ff6b35', '#5e5ce6']

function makeDefault(n = 6) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'g' + (i + 1),
    name: '第' + (i + 1) + '组',
    score: 0,
    color: GROUP_COLORS[i % GROUP_COLORS.length],
  }))
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
    if (Array.isArray(raw) && raw.length) return raw
  } catch {}
  return makeDefault(6)
}

const groups = ref(load())
watch(groups, (v) => {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(v)) } catch {}
}, { deep: true })

const sortedGroups = computed(() => [...groups.value].sort((a, b) => b.score - a.score))

function resolveGroup(refVal) {
  if (refVal && typeof refVal === 'object' && refVal.id) return groups.value.find((g) => g.id === refVal.id)
  const s = String(refVal ?? '').trim()
  if (!s) return null
  let g = groups.value.find((x) => x.id === s)
  if (g) return g
  g = groups.value.find((x) => x.name === s)
  if (g) return g
  const numMatch = s.match(/(\d+)/)
  if (numMatch) {
    const idx = Number(numMatch[1]) - 1
    if (idx >= 0 && idx < groups.value.length) return groups.value[idx]
  }
  const cnMap = { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 七: 6, 八: 7 }
  for (const [k, idx] of Object.entries(cnMap)) {
    if (s.includes(k + '组') && idx < groups.value.length) return groups.value[idx]
  }
  return null
}

function addScore(refVal, delta = 1) {
  const g = resolveGroup(refVal)
  if (!g) return null
  g.score += Number(delta) || 0
  return g
}

function resetScores() {
  groups.value.forEach((g) => { g.score = 0 })
}

function renameGroup(id, name) {
  const g = groups.value.find((x) => x.id === id)
  if (g && name && name.trim()) g.name = name.trim()
}

function setGroupCount(n) {
  const count = Math.max(2, Math.min(10, Number(n) || 6))
  if (count === groups.value.length) return
  if (count < groups.value.length) {
    groups.value = groups.value.slice(0, count)
  } else {
    for (let i = groups.value.length; i < count; i++) {
      groups.value.push({
        id: 'g' + (i + 1),
        name: '第' + (i + 1) + '组',
        score: 0,
        color: GROUP_COLORS[i % GROUP_COLORS.length],
      })
    }
  }
}

export function useScoreboard() {
  return { groups, sortedGroups, addScore, resetScores, renameGroup, setGroupCount }
}
