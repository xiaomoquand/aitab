import { ref } from 'vue'

const pendingTool = ref(null)
const toolListeners = new Set()

export function requestTool(id, payload = null) {
  pendingTool.value = { id, payload }
  toolListeners.forEach((fn) => {
    try { fn({ id, payload }) } catch (e) { console.error(e) }
  })
}

export function consumeToolRequest() {
  const req = pendingTool.value
  pendingTool.value = null
  return req
}

/* 兼容旧版只取工具 id 的调用 */
export function consumeToolIntent() {
  const req = consumeToolRequest()
  return req ? req.id : null
}

export function onToolRequest(fn) {
  toolListeners.add(fn)
  return () => toolListeners.delete(fn)
}

/* 跨页面请求 AI 对话（如主页推荐问题、文件总结、工具页快捷问 AI） */
const pendingAiPrompt = ref(null)
const aiPromptListeners = new Set()

export function requestAiPrompt(text, autoSend = true, attachments = null) {
  const item = { text: String(text || ''), autoSend, attachments, ts: Date.now() }
  pendingAiPrompt.value = item
  aiPromptListeners.forEach((fn) => {
    try { fn(item) } catch (e) { console.error(e) }
  })
}

export function consumeAiPrompt() {
  const item = pendingAiPrompt.value
  pendingAiPrompt.value = null
  return item
}

export function onAiPrompt(fn) {
  aiPromptListeners.add(fn)
  return () => aiPromptListeners.delete(fn)
}
