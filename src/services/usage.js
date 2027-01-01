/* 会话数据统计：token 估算、上游 usage 解析、上下文窗口解析与数值格式化。
   数据来源优先级：上游返回的 usage（精确） > 本地估算（按字符数折算，仅供参考）。 */

/** 粗略估算一段文本的 token 数：中日韩字符按 0.72 token/字，其余字符按 3.6 字符/token */
export function estimateTokens(text) {
  const s = typeof text === 'string' ? text : String(text ?? '')
  if (!s) return 0
  let cjk = 0
  let other = 0
  for (const ch of s) {
    const code = ch.codePointAt(0) || 0
    if (
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    ) cjk += 1
    else other += 1
  }
  return Math.ceil(cjk * 0.72 + other / 3.6)
}

function readNum(obj, keys) {
  if (!obj || typeof obj !== 'object') return null
  for (const k of keys) {
    const v = obj[k]
    if (typeof v === 'number' && Number.isFinite(v)) return v
  }
  return null
}

/**
 * 解析 OpenAI 兼容接口返回的 usage。
 * 缓存命中兼容：prompt_tokens_details.cached_tokens（OpenAI）、prompt_cache_hit_tokens（DeepSeek）、
 * cache_read_input_tokens（Anthropic 风格）、cached_tokens。
 * 上游未返回缓存字段时 cachedTokens 为 null（区别于 0：0 表示确实没命中）。
 */
export function parseUsage(usage) {
  if (!usage || typeof usage !== 'object') return null
  const prompt = readNum(usage, ['prompt_tokens', 'input_tokens', 'promptTokens'])
  const completion = readNum(usage, ['completion_tokens', 'output_tokens', 'completionTokens'])
  if (prompt === null && completion === null) return null
  const details = usage.prompt_tokens_details || usage.input_tokens_details || {}
  const cached =
    readNum(details, ['cached_tokens', 'cache_read_input_tokens']) ??
    readNum(usage, ['prompt_cache_hit_tokens', 'cache_read_input_tokens', 'cached_tokens', 'cached_input_tokens'])
  return {
    promptTokens: Math.max(0, prompt ?? 0),
    completionTokens: Math.max(0, completion ?? 0),
    cachedTokens: cached === null ? null : Math.max(0, cached),
  }
}

const WINDOW_KEYS = [
  'context_length', 'context_window', 'contextWindow', 'max_context_length', 'maxContextLength',
  'max_model_len', 'max_seq_len', 'max_input_tokens', 'input_token_limit', 'n_ctx', 'ctx_len',
]

/** 从上游 /models 的模型对象中解析上下文窗口（多个常见字段名、嵌套位置） */
export function parseContextWindow(model) {
  if (!model || typeof model !== 'object') return 0
  const containers = [
    model,
    model.top_provider, model.capabilities, model.capability,
    model.limits, model.limit, model.meta, model.architecture,
  ]
  for (const c of containers) {
    const v = readNum(c, WINDOW_KEYS)
    if (v && v >= 1024) return Math.round(v)
  }
  return 0
}

/* 常见模型公开文档中的上下文窗口（仅在上游未声明时兜底） */
const PRESET_WINDOWS = [
  [/deepseek-(chat|reasoner)/i, 131072],
  [/gpt-4o|gpt-4\.1|gpt-4-turbo/i, 128000],
  [/moonshot-v1-8k/i, 8192],
  [/moonshot-v1-32k/i, 32768],
  [/moonshot-v1-128k|kimi-k2/i, 131072],
  [/qwen2\.5:7b/i, 32768],
  [/llama3\.1/i, 131072],
]
export const DEFAULT_CONTEXT_WINDOW = 131072

/**
 * 解析当前模型的上下文窗口：
 * 上游 /models 声明的 context_length > 内置常见模型表 > 默认 128k（标记 default 以便界面注明为估算）
 */
export function resolveContextWindow(modelId, catalogEntry) {
  const fromCatalog = Number(catalogEntry?.contextWindow) || 0
  if (fromCatalog >= 1024) return { window: Math.round(fromCatalog), source: 'upstream' }
  const id = String(modelId || '')
  for (const [re, w] of PRESET_WINDOWS) {
    if (re.test(id)) return { window: w, source: 'preset' }
  }
  return { window: DEFAULT_CONTEXT_WINDOW, source: 'default' }
}

/** 153k / 12.3k / 1.2M / 980 */
export function formatTokenCount(n) {
  const v = Math.max(0, Math.round(Number(n) || 0))
  if (v < 1000) return String(v)
  if (v < 10000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`
  if (v < 1000000) return `${Math.round(v / 1000)}k`
  return `${(v / 1000000).toFixed(1).replace(/\.0$/, '')}M`
}

/** 149.4 */
export function formatTps(v) {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return ''
  if (n >= 1000) return Math.round(n).toString()
  return (Math.round(n * 10) / 10).toFixed(1)
}

/** 0.4 秒 / 8.4 秒 / 42 秒 / 1 分 25 秒 / 1 小时 5 分 */
export function formatDurationMs(ms) {
  const total = Math.max(0, Math.round(Number(ms) || 0))
  if (total < 1000) return `${Math.round(total / 100) / 10} 秒`
  const sec = total / 1000
  if (sec < 10) return `${Math.round(sec * 10) / 10} 秒`
  const totalSec = Math.round(sec)
  if (totalSec < 60) return `${totalSec} 秒`
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  if (m < 60) return s ? `${m} 分 ${s} 秒` : `${m} 分`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} 小时 ${rest} 分` : `${h} 小时`
}
