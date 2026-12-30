import { ref } from 'vue'
import { sendAiMessage } from '../services/ai.js'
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

  const isStale = () => controller.signal.aborted || myRunId !== activeRunId

  const onToken = (chunk) => {
    if (isStale() || !chunk) return
    reply.loading = false
    reply.text += chunk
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
      onToolResult,
      forceLocal: !!forceLocal,
    })
    if (myRunId !== activeRunId) return
    reply.loading = false
    if (controller.signal.aborted || res?.aborted) {
      reply.stopped = true
      reply.error = ''
      if (!reply.text.trim()) reply.text = '已停止生成'
    } else {
      if (!reply.text.trim() && res?.text) reply.text = String(res.text)
      if (!reply.text.trim() && !reply.toolRuns.length) reply.text = '已完成回复。'
      if (settings.general.tts && reply.text.trim()) {
        try { speak(reply.text) } catch {}
      }
    }
  } catch (err) {
    if (myRunId !== activeRunId) return
    reply.loading = false
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      reply.stopped = true
      reply.error = ''
      if (!reply.text.trim()) reply.text = '已停止生成'
    } else {
      reply.error = err?.message || 'AI 请求失败，请检查网络或接口设置后重试'
    }
  } finally {
    if (myRunId === activeRunId) {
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
    loading: true,
    error: '',
    toolRuns: [],
    liked: false,
    disliked: false,
  })
  const reply = messages.value[messages.value.length - 1]
  const historyForApi = messages.value.slice(0, -1)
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
    reply.stopped = true
    if (!reply.text.trim()) reply.text = '已停止生成'
  }
  generating.value = false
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
  reply.error = ''
  reply.toolRuns = []
  reply.liked = false
  reply.disliked = false
  reply.stopped = false

  const historyForApi = [
    ...messages.value.slice(0, index),
    { role: 'user', text: lastUser.text, attachments: lastUser.attachments },
  ]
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

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    saveCurrentConversation()
  })
}

export function useAiChat() {
  return {
    messages,
    generating,
    conversations,
    currentConvId,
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
