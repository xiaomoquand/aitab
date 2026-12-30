/* 思考强度档位：基础档位、上游档位解析、按模型能力解析与沿用逻辑
   档位严格对应上游 /models 返回的元数据（档位 id、数量、顺序与显示名均以 上游为准）；
   上游未提供时使用标准四档 Off / Low / High / Max，不再按模型名自行猜测档位。 */

export const EFFORT_RANK = {
  off: 0, none: 0, minimal: 1, light: 2, low: 3, medium: 4, mid: 4,
  high: 5, on: 5, extra_high: 6, xhigh: 7, max: 8, ultra: 9,
}

const BASE_EFFORT_DEFS = [
  { id: 'off', name: 'Off', desc: '关闭思考，直接快速作答' },
  { id: 'minimal', name: 'Minimal', desc: '极低思考，最快响应' },
  { id: 'low', name: 'Low', desc: '轻度思考，快速给出答案' },
  { id: 'medium', name: 'Medium', desc: '均衡思考，适合日常课堂问答' },
  { id: 'high', name: 'High', desc: '深度推理，适合数学与逻辑题' },
  { id: 'xhigh', name: 'XHigh', desc: '更深推理，适合复杂综合题与长链条任务' },
  { id: 'max', name: 'Max', desc: '最高档位，多角度验证后再作答' },
]
const DEFAULT_EFFORT_IDS = ['off', 'low', 'high', 'max']
const EFFORT_BY_ID = Object.fromEntries(BASE_EFFORT_DEFS.map((e) => [e.id, e]))

export const THINKING_EFFORTS = ['off', 'low', 'medium', 'high', 'max'].map((id) => ({ ...EFFORT_BY_ID[id] }))

function aliasToId(raw) {
  if (raw === null || raw === undefined) return ''
  const flat = String(raw).replace(/\s+/g, '').toLowerCase()
  if (!flat) return ''
  if (['off', 'none', 'disabled', 'false', '0', '关闭', '无', '关'].includes(flat)) return 'off'
  if (['minimal', 'min', '极低', '最低'].includes(flat)) return 'minimal'
  if (['light', '很低', '较低'].includes(flat)) return 'low'
  if (['low', '低'].includes(flat)) return 'low'
  if (['medium', 'mid', 'normal', '中', '中等'].includes(flat)) return 'medium'
  if (['high', 'on', 'true', '1', '高'].includes(flat)) return 'high'
  if (['extra_high', 'xhigh', 'xh', 'veryhigh', '超高', '很高'].includes(flat)) return 'xhigh'
  if (['max', 'maximum', 'ultra', 'highest', '极高', '最高', '最大'].includes(flat)) return 'max'
  return ''
}

const COUNT_PRESETS = {
  1: ['medium'],
  2: ['high', 'max'],
  3: ['low', 'high', 'max'],
  4: ['off', 'low', 'high', 'max'],
  5: ['off', 'low', 'medium', 'high', 'max'],
  6: ['off', 'minimal', 'low', 'medium', 'high', 'max'],
}

function cleanLabel(raw) {
  if (raw === null || raw === undefined) return ''
  const text = String(raw).trim()
  if (!text || text.length > 18) return ''
  return text
}

/**
 * 把上游 / 预设中的档位数据归一化为标准档位对象数组（按强度排序）。
 * 支持字符串数组、对象数组（id/name/value）、逗号或斜杠分隔字符串、纯数字序列。
 */
export function normalizeEffortList(raw) {
  if (!raw) return null
  let items = []
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return null
    // 纯 JSON 字符串
    if (/^[\[{]/.test(trimmed)) {
      try {
        return normalizeEffortList(JSON.parse(trimmed))
      } catch {}
    }
    items = trimmed.split(/[,/|，、\s]+/).filter(Boolean)
  } else if (Array.isArray(raw)) {
    items = raw
  } else if (typeof raw === 'object') {
    // 对象形式：{ low: true, high: true } 或 { levels: [...] }
    if (Array.isArray(raw.levels)) return normalizeEffortList(raw.levels)
    if (Array.isArray(raw.efforts)) return normalizeEffortList(raw.efforts)
    items = Object.keys(raw).filter((k) => raw[k])
  } else {
    return null
  }
  if (!items.length) return null

  // 纯数字序列（如 [1, 2, 3]）按档位数量映射
  if (items.every((it) => typeof it === 'number' && Number.isFinite(it))) {
    const count = new Set(items).size
    const preset = COUNT_PRESETS[count] || COUNT_PRESETS[4]
    return preset.map((id) => ({ ...EFFORT_BY_ID[id] }))
  }

  const entries = []
  for (const item of items) {
    let id = ''
    let label = ''
    if (typeof item === 'string') {
      id = aliasToId(item)
    } else if (item && typeof item === 'object') {
      id = aliasToId(item.id ?? item.value ?? item.key ?? item.name ?? item.label ?? item.level)
      label = cleanLabel(item.label ?? item.title ?? item.display_name ?? item.displayName ?? item.name)
    } else if (typeof item === 'number') {
      id = aliasToId(item)
    }
    if (id && !entries.some((e) => e.id === id)) entries.push({ id, label })
  }
  if (!entries.length) return null
  entries.sort((a, b) => (EFFORT_RANK[a.id] ?? 99) - (EFFORT_RANK[b.id] ?? 99))
  // 档位数量、档位 id 与顺序完全以传入的上游数据为准；仅当上游对象提供了显示名时沿用其显示名
  return entries.map(({ id, label }) => ({
    ...EFFORT_BY_ID[id],
    name: label || EFFORT_BY_ID[id].name,
  }))
}

/** 从上游 /models 返回的模型对象中解析思考档位（兼容多种常见字段名） */
export function parseUpstreamEfforts(model) {
  if (!model || typeof model !== 'object') return null
  const cap = model.capabilities || model.capability || {}
  const reasoning = model.reasoning || model.thinking || model.effort || {}
  const candidates = [
    model.efforts, model.supported_efforts, model.supportedEfforts,
    model.reasoning_efforts, model.reasoningEfforts,
    model.reasoning_effort, model.reasoningEffort,
    model.thinking_efforts, model.thinking_levels, model.thinkingLevels,
    model.effort_levels, model.effortLevels, model.supported_reasoning_efforts,
    model.supported_reasoning_levels, model.reasoning_levels,
    cap.efforts, cap.supported_efforts, cap.reasoning_efforts,
    cap.reasoning_effort, cap.thinking_levels, cap.thinkingLevels,
    reasoning.efforts, reasoning.levels, reasoning.options, reasoning.supported,
    typeof reasoning === 'string' || Array.isArray(reasoning) ? reasoning : undefined,
  ]
  for (const raw of candidates) {
    const normalized = normalizeEffortList(raw)
    if (normalized && normalized.length) return normalized
  }
  return null
}

/** 上游未提供档位元数据时的标准回退档位 */
export function defaultEffortLevels() {
  return DEFAULT_EFFORT_IDS.map((id) => ({ ...EFFORT_BY_ID[id] }))
}

/**
 * 解析当前模型实际可用的档位（严格以上游为准）：
 * 上游获取到的档位（modelCatalog） > 模型预设显式 efforts > 标准四档 Off / Low / High / Max
 */
export function resolveEffortLevels(modelId, modelMeta, catalogEntry) {
  let levels = normalizeEffortList(catalogEntry?.efforts)
  if (!levels || !levels.length) levels = normalizeEffortList(modelMeta?.efforts)
  if (!levels || !levels.length) levels = defaultEffortLevels()
  return levels
}

export function defaultEffortId(levels) {
  const ids = (levels || []).map((l) => l.id)
  if (!ids.length) return 'medium'
  if (ids.includes('medium')) return 'medium'
  if (ids.includes('high')) return 'high'
  return ids[Math.floor((ids.length - 1) / 2)]
}

/** 切换模型时沿用档位：同名档位优先，其次映射到强度最接近的档位（不把普通档位映射成 off） */
export function carryEffortId(prevId, levels) {
  const ids = (levels || []).map((l) => l.id)
  if (!ids.length) return 'medium'
  if (ids.includes(prevId)) return prevId
  const pref = defaultEffortId(levels)
  const prevRank = EFFORT_RANK[prevId]
  if (prevRank === undefined) return pref
  let best = pref
  let bestDist = Math.abs((EFFORT_RANK[pref] ?? 4) - prevRank)
  for (const id of ids) {
    if (id === 'off') continue
    const d = Math.abs((EFFORT_RANK[id] ?? 4) - prevRank)
    if (d < bestDist) {
      best = id
      bestDist = d
    }
  }
  return best
}

/* 文本颜色与滑块内部公式保持一致：蓝 → 紫，关闭档使用系统次要色 */
const COLOR_BLUE = [77, 147, 248]
const COLOR_TEXT_VIOLET = [139, 92, 246]
const clamp01 = (v) => (!(v > 0) ? 0 : v > 1 ? 1 : v)
export function isOffEffort(level) {
  if (!level) return false
  const flat = String(level.id || '').replace(/\s+/g, '').toLowerCase()
  return flat === 'off' || flat === 'none' || flat === '关闭'
}
export function effortTextColor(level, pct) {
  if (isOffEffort(level)) return '#76756f'
  const energy = clamp01((clamp01(pct) - 1 / 3) / (2 / 3))
  const r = Math.round(COLOR_BLUE[0] + (COLOR_TEXT_VIOLET[0] - COLOR_BLUE[0]) * energy)
  const g = Math.round(COLOR_BLUE[1] + (COLOR_TEXT_VIOLET[1] - COLOR_BLUE[1]) * energy)
  const b = Math.round(COLOR_BLUE[2] + (COLOR_TEXT_VIOLET[2] - COLOR_BLUE[2]) * energy)
  return `rgb(${r},${g},${b})`
}
export function effortColorAt(level, index, total) {
  const pct = total > 1 ? index / (total - 1) : 0
  return effortTextColor(level, pct)
}
export function effortHintFor(effortId, levelName) {
  const label = levelName || EFFORT_BY_ID[effortId]?.name || effortId
  return {
    off: '【思考档位：Off】直接给出简明答案，无需展开推理过程。',
    minimal: '【思考档位：Minimal】只做最必要的思考，优先快速给出答案。',
    low: '【思考档位：Low】快速抓住要点作答，只补充最必要的推理。',
    medium: '【思考档位：Medium】先理清思路，再给出关键步骤与结论。',
    high: '【思考档位：High】请进行充分、细致的分步推理，检查每步后再下结论。',
    xhigh: '【思考档位：XHigh】请进行更深层次的推理，拆解复杂条件并交叉验证关键步骤后再作答。',
    max: '【思考档位：Max】请用最高强度深度思考：多角度分析、逐步验证并排查易错点，再给出完整可靠的结论。',
  }[effortId] || `【思考档位：${label}】请按该强度进行思考后作答。`
}
