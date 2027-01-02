/**
 * 在线搜索（AI 助手「在线搜索」选项使用）。
 * 经本地桥 GET /__websearch 检索网页（必应 RSS，由 server/bridges.mjs 提供，dev / 预览 / 桌面版均可用）。
 * 只读检索，不保存任何数据。
 */

const ENDPOINT = '/__websearch'

/**
 * 联网搜索。
 * @returns {Promise<{ ok: boolean, results: Array<{title:string,url:string,snippet:string}>, query?: string, error?: string }>}
 */
export async function searchWeb(query, { count = 5, signal } = {}) {
  const q = String(query || '').replace(/\s+/g, ' ').trim()
  if (!q) return { ok: false, results: [], error: '缺少搜索关键词' }
  try {
    const n = Math.max(1, Math.min(8, Math.round(Number(count) || 5)))
    const url = `${ENDPOINT}?q=${encodeURIComponent(q.slice(0, 120))}&count=${n}`
    const res = await fetch(url, { signal })
    let json = null
    try { json = await res.json() } catch {}
    if (!res.ok || !json?.ok) {
      return { ok: false, results: [], query: q, error: json?.error || `搜索服务暂不可用（${res.status}）` }
    }
    return { ok: true, query: json.query || q, results: Array.isArray(json.results) ? json.results : [] }
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    return { ok: false, results: [], query: q, error: '搜索服务不可用（需要本地服务或桌面版）' }
  }
}

/** 把口语化问题清理成更适合检索的关键词（本地模式 / 推理模型直接搜索时用） */
export function toSearchQuery(text) {
  const raw = String(text || '').trim()
  const cleaned = raw
    .replace(/[?？!！。，,；;]+/g, ' ')
    .replace(
      /^\s*(请|麻烦|帮我|帮忙)?\s*(你)?\s*(介绍一下|介绍下|介绍|什么是|啥是|解释一下|解释下|解释|说说|讲讲|讲一下|说一下|查一下|查查|查询一下|查询|搜索一下|搜一下|搜索|搜搜|了解一下|了解)\s*/u,
      '',
    )
    .replace(/\s*(是什么|什么意思|的含义|的定义|的原理)\s*$/u, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return cleaned || raw.slice(0, 60)
}

/** 把搜索结果整理成给模型 / 工具卡片用的纯文本 */
export function formatSearchResultsText(query, results = []) {
  if (!results.length) return `联网搜索「${query}」没有找到相关结果。`
  const lines = results.map((r, i) => `${i + 1}. ${r.title}\n${r.snippet || ''}\n来源：${r.url}`.trim())
  return `联网搜索「${query}」的前 ${results.length} 条结果：\n${lines.join('\n\n')}`
}
