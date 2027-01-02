import { reactive, computed, watch } from 'vue'

export const AI_PRESETS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek V3', desc: '响应快，适合课堂问答与控场', badge: '推荐', vision: false },
      { id: 'deepseek-reasoner', name: 'DeepSeek R1', desc: '深度推理，擅长数学与逻辑题', badge: '推理', vision: false },
    ],
  },
  {
    id: 'zhipu',
    name: '智谱 GLM（含免费模型）',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: [
      { id: 'glm-4-flash', name: 'GLM-4-Flash', desc: '官方免费，日常答疑与工具调用', badge: '免费', vision: false },
      { id: 'glm-4v-flash', name: 'GLM-4V-Flash', desc: '免费视觉模型，可识别图片与板书', badge: '免费·视觉', vision: true },
      { id: 'glm-4-plus', name: 'GLM-4-Plus', desc: '更强综合能力', badge: 'Plus', vision: false },
    ],
  },
  {
    id: 'kimi',
    name: 'Kimi（月之暗面）',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: [
      { id: 'kimi-k2-0711-preview', name: 'Kimi K2', desc: '长文本与工具调用能力强', badge: '推荐', vision: false },
      { id: 'moonshot-v1-8k-vision-preview', name: 'Moonshot 视觉', desc: '支持图片理解', badge: '视觉', vision: true },
    ],
  },
  {
    id: 'qwen',
    name: '通义千问（阿里云）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: [
      { id: 'qwen-plus', name: 'Qwen-Plus', desc: '均衡快速，适合日常教学', badge: '均衡', vision: false },
      { id: 'qwen-turbo', name: 'Qwen-Turbo', desc: '极速响应', badge: '极速', vision: false },
      { id: 'qwen-vl-plus', name: 'Qwen-VL-Plus', desc: '视觉理解，识别板书与作业照片', badge: '视觉', vision: true },
    ],
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: [
      { id: 'Qwen/Qwen2.5-7B-Instruct', name: 'Qwen2.5-7B', desc: '免费开源模型', badge: '免费', vision: false },
      { id: 'deepseek-ai/DeepSeek-V3', name: 'DeepSeek-V3', desc: '高性能对话', badge: '热门', vision: false },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI 兼容接口',
    baseUrl: 'https://api.openai.com/v1',
    models: [
      { id: 'gpt-4o-mini', name: 'GPT-4o mini', desc: '轻量快速，支持多模态', badge: 'Mini', vision: true },
      { id: 'gpt-4o', name: 'GPT-4o', desc: '旗舰多模态模型', badge: '旗舰', vision: true },
    ],
  },
  {
    id: 'ofm',
    name: 'Our Free Model（本机）',
    baseUrl: 'http://127.0.0.1:18900/v1',
    models: [
      { id: 'combo:recommended-free', name: '推荐免费组', desc: 'Our Free Model 本机聚合，自动回退可用模型', badge: '本机', vision: false },
    ],
  },
  {
    id: 'ollama',
    name: '本地 Ollama（免 Key）',
    baseUrl: 'http://127.0.0.1:11434/v1',
    models: [
      { id: 'qwen2.5:7b', name: 'Qwen2.5 7B (本地)', desc: '本机离线运行，数据不出教室', badge: '本地', vision: false },
      { id: 'llama3.1', name: 'Llama 3.1 (本地)', desc: '本机离线运行', badge: '本地', vision: false },
    ],
  },
  { id: 'custom', name: '自定义 OpenAI 兼容接口', baseUrl: '', models: [] },
]

/* 思考档位基础定义与解析逻辑统一维护在 services/efforts.js */
import { resolveEffortLevels, THINKING_EFFORTS } from '../services/efforts.js'
export { THINKING_EFFORTS }

const SETTINGS_KEY = 'aitab-settings-v1'

const DEFAULTS = {
  schoolStage: '小学',
  ai: {
    preset: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    apiKey: '',
    keys: {},
    model: 'deepseek-chat',
    effort: 'high', // 思考档位：随当前模型的上游档位能力动态校验
    modelCatalog: {}, // 上游 /models 返回的模型目录（含上游思考档位 efforts 等能力）
    remoteModels: [], // 上游 /models 返回的可用模型 ID 列表
    modelsFetchedAt: 0, // 最近一次从上游拉取模型列表的时间
    visibleModels: null, // 在 AI 助手模型选择中显示的模型 ID 白名单；null = 未配置（全部显示）
    webSearch: false, // 在线搜索：AI 助手档位面板左侧复选框，开启后允许联网检索最新资料
    avatar: '', // AI 助手自定义头像（压缩后的图片 dataURL，空 = 默认机器人图标）
    temperature: 0.7,
    systemPrompt:
      '你是「班级 AI 助手」，服务于中小学教室大屏，是一位亲切、专业、高效的课堂帮手。回答要求：1) 简洁清晰、口语化，适合投影朗读；2) 数学题给出清晰步骤与答案；3) 可以使用工具直接操作班级大屏工具箱（计时、点名、小组加分、打开工具、切主题、大字广播等），有相关需求时优先调用工具，不要只口头答应；4) 涉及个人信息时积极正向、保护自尊。',
  },
  general: {
    sound: true,
    tts: false,
    notify: true,
    reduceMotion: false,
    btnStyle: 'glass', // 主按钮风格：glass 液态玻璃渐变（默认）| solid 纯色
    petSayRollCall: true, // 随机点名（含桌宠快捷抽号）时让桌宠小黑播报抽中结果
  },
  weather: {
    provider: 'qweather', // qweather | openmeteo
    authType: 'apikey', // apikey | jwt（文档推荐 JWT）
    // 凭据不再写死在源码里：开发期由 .env.local 经 /__dev_credentials 注入，生产构建默认为空
    apiHost: '',
    apiKey: '',
    jwt: { kid: '', iss: '', sub: '', privateKey: '' },
    city: '北京',
    locationId: '',
    lat: 39.9042,
    lon: 116.4074,
  },
}

function deepMerge(base, extra) {
  const out = Array.isArray(base) ? [...base] : { ...base }
  if (!extra || typeof extra !== 'object') return out
  for (const k of Object.keys(base)) {
    if (extra[k] === undefined) continue
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], extra[k])
    } else {
      out[k] = extra[k]
    }
  }
  for (const k of Object.keys(extra)) {
    if (!(k in out)) out[k] = extra[k]
  }
  return out
}

function loadSettings() {
  try {
    const merged = deepMerge(DEFAULTS, JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'))
    // 旧默认系统提示词含「老师帮手 / 老师提出 / 学生信息」称呼，升级为去称呼版本（仅当用户未自定义时）
    if (merged?.ai && typeof merged.ai.systemPrompt === 'string' && merged.ai.systemPrompt.includes('老师帮手')) {
      merged.ai.systemPrompt = DEFAULTS.ai.systemPrompt
    }
    return merged
  } catch {
    return JSON.parse(JSON.stringify(DEFAULTS))
  }
}

const settings = reactive(loadSettings())

let syncingSettings = false
watch(
  settings,
  (val) => {
    if (syncingSettings) return
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(val))
    } catch {}
  },
  { deep: true },
)

// 多窗口（快速识别屏幕 / 迷你计时浮层）与主窗口共用同一份 localStorage 设置：
// 浮层里切换模型 / 思考档位 / 在线搜索后，主窗口实时同步，避免两边设置不一致
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e || e.key !== SETTINGS_KEY || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue)
      if (!parsed || typeof parsed !== 'object') return
      syncingSettings = true
      Object.assign(settings, deepMerge(DEFAULTS, parsed))
      syncingSettings = false
    } catch {
      syncingSettings = false
    }
  })
}

function applyReduceMotion() {
  document.documentElement.classList.toggle('reduce-motion', !!settings.general.reduceMotion)
}
watch(() => settings.general.reduceMotion, applyReduceMotion, { immediate: true })

/* 主按钮风格：glass 液态玻璃渐变 / solid 纯色，写到 <html data-btn-style> 上由 CSS 变量切换 */
function applyBtnStyle() {
  const v = settings.general.btnStyle === 'solid' ? 'solid' : 'glass'
  document.documentElement.setAttribute('data-btn-style', v)
}
watch(() => settings.general.btnStyle, applyBtnStyle, { immediate: true })

const currentPreset = computed(
  () => AI_PRESETS.find((p) => p.id === settings.ai.preset) || AI_PRESETS[0],
)

const modelOptions = computed(() => {
  const list = []
  const seen = new Set()
  const catalog = settings.ai.modelCatalog || {}
  // 已从上游拉取列表时，只展示上游真实可用的模型，不再塞入内置演示模型占位
  const upstreamIds = Array.isArray(settings.ai.remoteModels) ? settings.ai.remoteModels : []
  for (const id of upstreamIds) {
    if (!id || seen.has(id)) continue
    seen.add(id)
    const entry = catalog[id]
    const levels = resolveEffortLevels(id, null, entry)
    const hasUpstreamEfforts = !!(entry && Array.isArray(entry.efforts) && entry.efforts.length)
    list.push({
      id,
      name: id,
      desc: hasUpstreamEfforts
        ? `上游模型 · ${levels.map((l) => l.name).join(' / ')}`
        : '上游模型',
      badge: '',
      vision: false,
    })
  }
  // 尚未拉取上游列表时，仅保留当前正在使用的模型，不展示内置演示模型列表
  if (!list.length) {
    const cur = settings.ai.model
    if (cur) {
      const presetMeta = (currentPreset.value.models || []).find((m) => m.id === cur)
      list.push({
        id: cur,
        name: presetMeta?.name || cur,
        desc: presetMeta?.desc || '当前使用的模型',
        badge: '当前',
        vision: !!presetMeta?.vision,
      })
    }
  }
  return list
})

const currentModelMeta = computed(
  () => modelOptions.value.find((m) => m.id === settings.ai.model) || modelOptions.value[0],
)

/** AI 助手模型选择里展示的模型：只保留在设置页勾选过的（visibleModels 为 null 时全部显示） */
const assistantModelOptions = computed(() => {
  const all = modelOptions.value
  const vis = settings.ai.visibleModels
  if (!Array.isArray(vis)) return all
  const allow = new Set(vis)
  return all.filter((m) => allow.has(m.id))
})

const isAiConfigured = computed(
  () => Boolean(settings.ai.apiKey.trim()) || settings.ai.preset === 'ollama',
)

function applyPreset(presetId) {
  const next = AI_PRESETS.find((p) => p.id === presetId)
  if (!next) return
  const changed = settings.ai.preset !== next.id
  settings.ai.keys[settings.ai.preset] = settings.ai.apiKey
  settings.ai.preset = next.id
  settings.ai.baseUrl = next.baseUrl
  settings.ai.apiKey = settings.ai.keys[next.id] || ''
  // 切换服务商后清空上一家的上游模型与档位目录，避免档位错配
  if (changed) {
    settings.ai.remoteModels = []
    settings.ai.modelCatalog = {}
    settings.ai.modelsFetchedAt = 0
    settings.ai.visibleModels = null
  }
  if (next.models.length) settings.ai.model = next.models[0].id
}

const DEV_CRED_FLAG = 'aitab-dev-credentials-v1'

/**
 * 开发期默认凭据：只在 `vite dev` 下由 .env.local 经 /__dev_credentials 注入。
 * 生产构建中 import.meta.env.DEV 为 false，整段代码会被摇掉，产物里不含任何密钥。
 * 每个浏览器只注入一次，之后以「设置 → 天气接口」里手工填写的内容为准。
 */
export async function applyDevCredentials() {
  if (!import.meta.env.DEV) return false
  try {
    if (localStorage.getItem(DEV_CRED_FLAG)) return false
    const res = await fetch('/__dev_credentials', { cache: 'no-store' })
    if (!res.ok) return false
    const j = await res.json()
    const w = j?.weather || {}
    if (!w.apiHost && !w.apiKey) return false
    if (!settings.weather.apiHost && w.apiHost) settings.weather.apiHost = w.apiHost
    if (!settings.weather.apiKey && w.apiKey) settings.weather.apiKey = w.apiKey
    localStorage.setItem(DEV_CRED_FLAG, '1')
    return true
  } catch {
    return false
  }
}

export function useSettings() {
  return {
    settings,
    currentPreset,
    modelOptions,
    assistantModelOptions,
    currentModelMeta,
    isAiConfigured,
    applyPreset,
  }
}
