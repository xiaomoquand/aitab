import { ref, computed } from 'vue'
import { sendAiMessage, estimateContextTokens } from '../services/ai.js'
import { resolveContextWindow, estimateTokens } from '../services/usage.js'
import { useSettings } from './useSettings.js'
import { useToast } from './useToast.js'
import { speak, cancelSpeech } from '../services/sound.js'

const STORAGE_KEY = 'aitab-ai-conversations-v1'
const MAX_CONVERSATIONS = 50

const { settings } = useSettings()
const { toast } = useToast()

let seq = 0
function uid(prefix = 'id') {
  seq += 1
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}${Math.random().toString(36).slice(2, 5)}`
}

/* ==================== 模块级单例状态（跨页面切换不中断） ==================== */
const messages = ref([])
const generating = ref(false)
const conversations = ref(loadConversations())
const currentConvId = ref(null)

let abortController = null
let activeReply = null
let activeRunId = 0

/* ==================== 生成计时（用于「会话数据详情」的模型累计时间实时走表） ==================== */
const generatingElapsed = ref(0)
let genTimer = null
let genStartedAt = 0
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function startGenClock() {
  stopGenClock()
  genStartedAt = nowMs()
  generatingElapsed.value = 0
  genTimer = setInterval(() => {
    generatingElapsed.value = Math.max(0, nowMs() - genStartedAt)
  }, 250)
}
function stopGenClock() {
  if (genTimer) {
    clearInterval(genTimer)
    genTimer = null
  }
  generatingElapsed.value = 0
  genStartedAt = 0
}

/** 发送前先挂一份「进行中」的统计（上下文按当前请求估算，上游返回 usage 后替换为精确值） */
function pendingStats(historyForApi) {
  const localMode = !settings.ai.apiKey.trim() && settings.ai.preset !== 'ollama'
  return {
    source: localMode ? 'local' : 'remote',
    model: localMode ? 'local' : settings.ai.model,
    durationMs: 0,
    ttftMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    cachedTokens: null,
    contextTokens: localMode ? 0 : estimateContextTokens(historyForApi),
    estimated: true,
    pending: true,
    rounds: 1,
  }
}

function cleanStats(s) {
  if (!s || typeof s !== 'object') return null
  const num = (v) => Math.max(0, Math.round(Number(v) || 0))
  return {
    source: s.source === 'local' ? 'local' : 'remote',
    model: String(s.model || ''),
    durationMs: num(s.durationMs),
    ttftMs: num(s.ttftMs),
    promptTokens: num(s.promptTokens),
    completionTokens: num(s.completionTokens),
    cachedTokens: typeof s.cachedTokens === 'number' && Number.isFinite(s.cachedTokens) ? Math.max(0, Math.round(s.cachedTokens)) : null,
    contextTokens: num(s.contextTokens),
    estimated: !!s.estimated,
    rounds: Math.max(1, Math.round(Number(s.rounds) || 1)),
  }
}

/* ==================== 时间与持久化工具 ==================== */
export function formatConvTime(ts) {
  const d = new Date(Number(ts) || Date.now())
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const dayDiff = Math.round((startOfToday - startOfDay) / 86400000)
  if (dayDiff <= 0) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (dayDiff === 1) return '昨天'
  if (dayDiff < 7) return `周${'日一二三四五六'[d.getDay()]}`
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

function cleanPlainText(text) {
  return String(text || '')
    .replace(/[#*`_>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanAttachmentsForStorage(attachments) {
  if (!Array.isArray(attachments) || !attachments.length) return undefined
  return attachments.map((a) => {
    const item = {
      name: String(a?.name || '附件'),
      type: a?.type || (a?.dataUrl ? 'image' : 'file'),
    }
    if (a?.content) item.content = String(a.content).slice(0, 3000)
    if (a?.dataUrl) item.placeholder = '图片附件（历史记录仅保留文件名）'
    return item
  })
}

function clonePlain(value, fallback) {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return fallback
  }
}

function serializeMessage(m) {
  const out = {
    id: m.id || uid('m'),
    role: m.role === 'user' ? 'user' : 'ai',
    text: String(m.text || ''),
    loading: false,
    error: m.error ? String(m.error) : '',
    liked: !!m.liked,
    disliked: !!m.disliked,
    toolRuns: Array.isArray(m.toolRuns) ? clonePlain(m.toolRuns, []) : [],
  }
  const thinking = String(m.thinking || '')
  if (thinking) out.thinking = thinking.slice(0, 16000)
  const stats = cleanStats(m.stats)
  if (stats) out.stats = stats
  const atts = cleanAttachmentsForStorage(m.attachments)
  if (atts) out.attachments = atts
  return out
}

function loadConversations() {
  try {
    if (typeof localStorage === 'undefined') return []
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((c) => c && typeof c === 'object' && Array.isArray(c.messages) && c.messages.length)
      .map((c) => {
        const msgs = c.messages
          .filter((m) => m && (m.role === 'user' || m.role === 'ai'))
          .map((m) => ({
            ...serializeMessage(m),
            // 恢复历史时保留已去除 dataUrl 的附件占位信息
            ...(Array.isArray(m.attachments) ? { attachments: m.attachments } : {}),
          }))
        return {
          id: String(c.id || uid('conv')),
          title: String(c.title || '课堂对话'),
          time: c.time || formatConvTime(c.updatedAt),
          preview: String(c.preview || ''),
          updatedAt: Number(c.updatedAt) || Date.now(),
          messages: msgs,
        }
      })
      .filter((c) => c.messages.length)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_CONVERSATIONS)
  } catch {
    return []
  }
}

function persistConversations() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations.value))
  } catch {}
}

function hasMeaningfulContent(m) {
  if (m.role === 'user') return !!(String(m.text || '').trim() || m.attachments?.length)
  return !!(String(m.text || '').trim() || m.toolRuns?.length)
}

function saveCurrentConversation() {
  try {
    const list = messages.value.filter(hasMeaningfulContent)
    if (!list.length) return null
    if (!currentConvId.value) currentConvId.value = uid('conv')

    const firstUser = list.find((m) => m.role === 'user')
    const rawTitle = cleanPlainText(firstUser?.text) || firstUser?.attachments?.[0]?.name || '课堂对话'
    const title = rawTitle.length > 22 ? `${rawTitle.slice(0, 22)}…` : rawTitle

    const last = list[list.length - 1]
    let previewSource = cleanPlainText(last.text)
    if (!previewSource) {
      const lastRun = last.toolRuns?.[last.toolRuns.length - 1]
      previewSource = cleanPlainText(lastRun?.text) || (last.attachments?.length ? '图片 / 文件附件' : '课堂对话')
    }
    const preview = previewSource.slice(0, 64)
    const now = Date.now()
    const conv = {
      id: currentConvId.value,
      title: title || '课堂对话',
      time: formatConvTime(now),
      preview,
      updatedAt: now,
      messages: list.map(serializeMessage),
    }
    conversations.value = [conv, ...conversations.value.filter((c) => c.id !== conv.id)].slice(0, MAX_CONVERSATIONS)
    persistConversations()
    return conv
  } catch {
    return null
  }
}

function hydrateMessages(list) {
  return clonePlain(list || [], []).map((m) => ({
    ...m,
    id: m.id || uid('m'),
    loading: false,
    error: m.error || '',
    liked: !!m.liked,
    disliked: !!m.disliked,
    toolRuns: Array.isArray(m.toolRuns) ? m.toolRuns : [],
  }))
}

/* ==================== 生成控制 ==================== */
async function runCompletion(reply, historyForApi, { forceLocal = false } = {}) {
  const controller = new AbortController()
  abortController = controller
  activeReply = reply
  const myRunId = ++activeRunId
  generating.value = true
  reply.loading = true
  reply.error = ''
  const startedAt = nowMs()
  startGenClock()

  const isStale = () => controller.signal.aborted || myRunId !== activeRunId

  const onToken = (chunk) => {
    if (isStale() || !chunk) return
    reply.loading = false
    reply.thinkingLive = false
    reply.text += chunk
  }

  // 思考过程流式增量：边到边追加，界面实时显示（结束后保留可折叠）
  const onThinking = (chunk) => {
    if (isStale() || !chunk) return
    if (typeof reply.thinking !== 'string') reply.thinking = ''
    reply.thinking += chunk
    reply.thinkingLive = true
  }

  const onToolResult = (run) => {
    if (isStale() || !run) return
    if (!Array.isArray(reply.toolRuns)) reply.toolRuns = []
    reply.toolRuns.push({
      id: run.id || uid('tool'),
      name: run.name || 'tool',
      args: run.args || {},
      ok: run.ok !== false,
      text: run.text || '',
      card: run.card || null,
    })
  }

  try {
    const res = await sendAiMessage(historyForApi, {
      signal: controller.signal,
      onToken,
      onThinking,
      onToolResult,
      forceLocal: !!forceLocal,
    })
    if (myRunId !== activeRunId) return
    reply.loading = false
    reply.thinkingLive = false
    if (controller.signal.aborted || res?.aborted) {
      reply.stopped = true
      reply.error = ''
      if (!reply.text.trim()) reply.text = '已停止生成'
    } else {
      if (!reply.thinking.trim() && res?.thinking) reply.thinking = String(res.thinking)
      if (!reply.text.trim() && res?.text) reply.text = String(res.text)
      if (!reply.text.trim() && !reply.toolRuns.length) reply.text = '已完成回复。'
      if (settings.general.tts && reply.text.trim()) {
        try { speak(reply.text) } catch {}
      }
    }
    if (res?.stats) {
      reply.stats = { ...res.stats, pending: false }
    }
  } catch (err) {
    if (myRunId !== activeRunId) return
    reply.loading = false
    reply.thinkingLive = false
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      reply.stopped = true
      reply.error = ''
      if (!reply.text.trim()) reply.text = '已停止生成'
    } else {
      reply.error = err?.message || 'AI 请求失败，请检查网络或接口设置后重试'
    }
  } finally {
    if (myRunId === activeRunId) {
      // 中止 / 出错时没有上游 usage：按已生成内容补一份估算统计，保证数据栏不出现空白
      if (!reply.stats || reply.stats.pending) {
        const base = reply.stats && typeof reply.stats === 'object' ? reply.stats : pendingStats(historyForApi)
        reply.stats = {
          ...base,
          pending: false,
          estimated: true,
          durationMs: Math.max(0, Math.round(nowMs() - startedAt)),
          completionTokens: estimateTokens(reply.text || ''),
        }
      }
      // 上游未返回 usage 时，上下文按「系统提示词 + 最近消息 + 本条回复」估算
      if (reply.stats.source === 'remote' && !reply.stats.contextTokens) {
        reply.stats.contextTokens = estimateContextTokens([...historyForApi, reply])
      }
      stopGenClock()
      generating.value = false
      if (abortController === controller) abortController = null
      activeReply = null
      saveCurrentConversation()
    }
  }
}

function normalizeAttachmentsInput(attachments) {
  let raw = []
  if (Array.isArray(attachments)) raw = attachments
  else if (attachments && typeof attachments === 'object') raw = [attachments]
  return raw
    .filter((a) => a && (a.name || a.dataUrl || a.content))
    .map((a) => {
      const out = {
        name: String(a.name || '附件'),
        type: a.type || (a.dataUrl ? 'image' : 'file'),
      }
      if (a.dataUrl) out.dataUrl = a.dataUrl
      if (a.content) out.content = String(a.content)
      return out
    })
}

function defaultPromptForAttachments(atts) {
  const hasImage = atts.some((a) => a.type === 'image' || a.dataUrl)
  return hasImage
    ? '请描述这张图片的内容，并提炼可用于课堂讲解的知识点。'
    : '请帮我总结这份资料的核心要点，条理清晰。'
}

function send(text, attachments) {
  if (generating.value) {
    toast('AI 正在生成回复，可先点击停止或稍候', 'info')
    return false
  }
  const atts = normalizeAttachmentsInput(attachments)
  const q = String(text || '').trim() || (atts.length ? defaultPromptForAttachments(atts) : '')
  if (!q && !atts.length) return false

  if (!currentConvId.value) currentConvId.value = uid('conv')
  messages.value.push({
    id: uid('u'),
    role: 'user',
    text: q,
    ...(atts.length ? { attachments: atts } : {}),
    liked: false,
    disliked: false,
  })
  messages.value.push({
    id: uid('a'),
    role: 'ai',
    text: '',
    thinking: '',
    loading: true,
    error: '',
    toolRuns: [],
    liked: false,
    disliked: false,
  })
  const reply = messages.value[messages.value.length - 1]
  const historyForApi = messages.value.slice(0, -1)
  reply.stats = pendingStats(historyForApi)
  runCompletion(reply, historyForApi)
  return true
}

function stopGenerate({ save = true } = {}) {
  activeRunId += 1
  if (abortController) {
    try { abortController.abort() } catch {}
    abortController = null
  }
  const reply = activeReply || messages.value[messages.value.length - 1]
  if (reply && reply.role === 'ai' && reply.loading) {
    reply.loading = false
    reply.thinkingLive = false
    reply.stopped = true
    if (!reply.text.trim()) reply.text = '已停止生成'
    if (reply.stats) {
      const elapsed = genStartedAt ? Math.max(0, Math.round(nowMs() - genStartedAt)) : 0
      reply.stats = {
        ...reply.stats,
        pending: false,
        estimated: true,
        durationMs: reply.stats.durationMs || elapsed,
        completionTokens: estimateTokens(reply.text || ''),
      }
    }
  }
  generating.value = false
  stopGenClock()
  activeReply = null
  if (save) saveCurrentConversation()
}

function regenerate(index, forceLocal = false) {
  if (generating.value) return false
  const reply = messages.value[index]
  if (!reply || reply.role === 'user') return false
  const lastUser = messages.value.slice(0, index).reverse().find((m) => m.role === 'user')
  if (!lastUser) return false

  reply.loading = true
  reply.text = ''
  reply.thinking = ''
  reply.thinkingLive = false
  reply.error = ''
  reply.toolRuns = []
  reply.liked = false
  reply.disliked = false
  reply.stopped = false

  const historyForApi = [
    ...messages.value.slice(0, index),
    { role: 'user', text: lastUser.text, attachments: lastUser.attachments },
  ]
  reply.stats = pendingStats(historyForApi)
  runCompletion(reply, historyForApi, { forceLocal: !!forceLocal })
  return true
}

/* ==================== 会话管理与历史记录 ==================== */
function newChat(options = {}) {
  const saveOld = typeof options === 'boolean' ? options : options.save !== false
  if (generating.value || abortController) stopGenerate({ save: false })
  if (saveOld) saveCurrentConversation()
  messages.value = []
  currentConvId.value = uid('conv')
  try { cancelSpeech() } catch {}
}

function selectConversation(item) {
  const id = item && typeof item === 'object' ? item.id : item
  if (!id) return false
  if (id === currentConvId.value && messages.value.length) return true
  if (generating.value || abortController) stopGenerate({ save: false })
  saveCurrentConversation()
  const target = conversations.value.find((c) => c.id === id) || (Array.isArray(item?.messages) ? item : null)
  if (!target) return false
  messages.value = hydrateMessages(target.messages)
  currentConvId.value = target.id
  try { cancelSpeech() } catch {}
  return true
}

function deleteConversation(id) {
  conversations.value = conversations.value.filter((c) => c.id !== id)
  persistConversations()
  if (id === currentConvId.value) {
    newChat({ save: false })
  }
}

function clearConversations() {
  if (generating.value || abortController) stopGenerate({ save: false })
  conversations.value = []
  persistConversations()
  messages.value = []
  currentConvId.value = uid('conv')
  try { cancelSpeech() } catch {}
}

/* ==================== 会话数据详情（输入框下方统计条） ==================== */
const sessionStats = computed(() => {
  const list = messages.value
  const users = list.filter((m) => m.role === 'user' && hasMeaningfulContent(m))
  const aiMsgs = list.filter((m) => m.role === 'ai' && (hasMeaningfulContent(m) || m.loading || m.stats))
  const toolCalls = aiMsgs.reduce((n, m) => n + (Array.isArray(m.toolRuns) ? m.toolRuns.length : 0), 0)

  let finishedMs = 0
  let promptTokens = 0
  let completionTokens = 0
  let cachedTokens = 0
  let hasCache = false
  let hasUsage = false
  let estimated = false
  let genCount = 0

  for (const m of aiMsgs) {
    const s = m.stats
    if (!s || s.pending) continue
    if (s.durationMs > 0) {
      finishedMs += s.durationMs
      genCount += 1
    }
    if (s.completionTokens > 0) completionTokens += s.completionTokens
    if (s.promptTokens > 0) {
      promptTokens += s.promptTokens
      hasUsage = true
    }
    if (typeof s.cachedTokens === 'number') {
      cachedTokens += s.cachedTokens
      hasCache = true
    }
    if (s.estimated) estimated = true
  }

  const liveMs = generating.value ? generatingElapsed.value : 0
  const lastAi = aiMsgs[aiMsgs.length - 1]
  const lastStats = lastAi?.stats || null
  const localMode = lastStats
    ? lastStats.source === 'local'
    : (!settings.ai.apiKey.trim() && settings.ai.preset !== 'ollama')
  const modelId = lastStats?.model && lastStats.model !== 'local' ? lastStats.model : settings.ai.model
  const win = resolveContextWindow(modelId, settings.ai.modelCatalog?.[modelId])

  let contextTokens = 0
  if (!localMode) {
    if (lastStats && lastStats.contextTokens > 0) contextTokens = lastStats.contextTokens
    else contextTokens = estimateContextTokens(list)
  }
  const contextPct = !localMode && win.window > 0 ? (contextTokens / win.window) * 100 : 0
  const avgTps = finishedMs > 80 && completionTokens > 0 ? completionTokens / (finishedMs / 1000) : 0
  const cacheHit = hasCache && promptTokens > 0 ? cachedTokens / promptTokens : null

  return {
    rounds: users.length,
    replies: aiMsgs.length,
    toolCalls,
    steps: aiMsgs.length + toolCalls,
    genCount,
    totalMs: finishedMs + liveMs,
    finishedMs,
    liveMs,
    promptTokens,
    completionTokens,
    cachedTokens,
    hasUsage,
    hasCache,
    estimated,
    avgTps,
    cacheHit,
    modelId,
    generating: generating.value,
    context: {
      local: localMode,
      tokens: contextTokens,
      window: win.window,
      pct: contextPct,
      windowSource: win.source,
      estimated: !(lastStats && lastStats.promptTokens > 0),
    },
  }
})

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    saveCurrentConversation()
  })
  // 其他窗口（「快速识别屏幕」独立浮层）写入历史记录时，同步刷新主窗口的会话列表
  window.addEventListener('storage', (e) => {
    if (!e || e.key !== STORAGE_KEY) return
    try { conversations.value = loadConversations() } catch {}
  })
}

export function useAiChat() {
  return {
    messages,
    generating,
    conversations,
    currentConvId,
    sessionStats,
    send,
    stopGenerate,
    regenerate,
    newChat,
    selectConversation,
    switchConversation: selectConversation,
    deleteConversation,
    clearConversations,
    saveCurrentConversation,
    formatConvTime,
  }
}

export default useAiChat
