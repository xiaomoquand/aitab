import { useSettings } from '../composables/useSettings.js'
import { useSchedule, DAY_KEYS, DAY_LABELS } from '../composables/useSchedule.js'
import { useRollCall } from '../composables/useRollCall.js'
import { useTimer } from '../composables/useTimer.js'
import { formatSeconds } from '../composables/useTimer.js'
import { TOOL_DEFINITIONS, WEB_SEARCH_TOOL, executeToolboxTool } from './toolBus.js'
import { searchWeb, formatSearchResultsText, toSearchQuery } from './webSearch.js'
import { speak } from './sound.js'
import { effortHintFor, parseUpstreamEfforts } from './efforts.js'
import { estimateTokens, parseUsage, parseContextWindow } from './usage.js'

const { settings } = useSettings()

function endpointUrl(path = '/chat/completions') {
  const base = (settings.ai.baseUrl || '').trim().replace(/\/+$/, '')
  if (!base) throw new Error('请先在「设置 → AI 大模型服务」中填写接口地址（Base URL）')
  if (base.endsWith(path)) return base
  return base + path
}

function authHeaders() {
  const h = { 'Content-Type': 'application/json' }
  const key = settings.ai.apiKey.trim()
  if (key) h.Authorization = `Bearer ${key}`
  return h
}

async function fetchApi(url, method, headers, body, signal) {
  const opts = { method, headers, signal }
  if (body !== undefined) opts.body = JSON.stringify(body)
  let res
  try {
    res = await fetch(url, opts)
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    // 浏览器跨域（CORS）被拦截时，自动回退到同源 Vite 转发中间件，支持 SSE 透传
    if (location.protocol.startsWith('http')) {
      try {
        const relayRes = await fetch('/__ai_relay', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, method, headers, body }),
          signal,
        })
        if (relayRes.status !== 404) return relayRes
      } catch (relayErr) {
        if (relayErr?.name === 'AbortError') throw relayErr
      }
    }
    throw new Error(
      '无法连接到 AI 接口（网络不通或跨域限制）。请检查 Base URL 与网络；本地 Ollama 请设置环境变量 OLLAMA_ORIGINS=* 后重启。',
    )
  }
  return res
}

async function readErrorBody(res) {
  try {
    const text = await res.text()
    try {
      const j = JSON.parse(text)
      return j.error?.message || j.message || j.error || text.slice(0, 300)
    } catch {
      return text.slice(0, 300)
    }
  } catch {
    return ''
  }
}

async function ensureOk(res) {
  if (res.ok) return
  const detail = await readErrorBody(res)
  if (res.status === 401 || res.status === 403) {
    throw new Error(`API Key 无效或未授权（${res.status}）：${detail || '请检查密钥是否正确、账户是否开通'}`)
  }
  if (res.status === 404) {
    throw new Error(`接口或模型不存在（404）：${detail || '请确认 Base URL 是否包含 /v1 以及模型名称是否正确'}`)
  }
  if (res.status === 429) {
    throw new Error(`请求过于频繁或额度不足（429）：${detail}`)
  }
  throw new Error(`AI 服务返回错误（${res.status}）：${detail || '未知错误'}`)
}

function buildSystemPrompt() {
  const roll = useRollCall()
  const sched = useSchedule()
  const { currentInfo } = sched
  const now = new Date()
  const dateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${'日一二三四五六'[now.getDay()]}`
  let courseCtx = ''
  if (currentInfo.value.dayIdx >= 0) {
    const list = sched.schedule.value[DAY_KEYS[currentInfo.value.dayIdx]] || []
    courseCtx = `今天课程：${list.join('、')}`
  }
  const effortHint = effortHintFor(settings.ai.effort || 'medium')
  const webRule = settings.ai.webSearch
    ? '\n【在线搜索】已开启在线搜索：涉及最新资讯、实时数据、事实核查或你不确定的内容时，先调用 web_search 工具检索，再结合结果作答；引用时注明来源网站，不要编造搜索结果。'
    : ''
  return (
    (settings.ai.systemPrompt || '').trim() +
    `\n\n${effortHint}` +
    webRule +
    `\n\n【当前课堂环境】共 ${roll.roster.value.length} 人；当前时间：${dateStr} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}。${courseCtx}\n【工具使用规则】你可以直接调用提供的工具操作教室大屏：计时、随机点名、打开工具、切换主题、查询天气与课程表。工具箱目前有 7 个工具：随机点名、课堂计时器、自动翻页、倒数日、班级值日、考试日程、天气实况，可按需用 open_tool 打开。需要操作大屏或查询实时数据时务必调用工具，不要假装已经执行。回答控制在 300 字以内，条理清晰，适合投影展示。\n【排版规则】用简洁易读的 Markdown 排版（小标题、短列表、对比用表格、重点加粗）；数学式写成日常手写格式：除号用 ÷（不要用斜杠 /），乘号用 ×，分数写成 a÷b（如 (1+2)÷3），幂写成 x²，根号用 √；不要输出 LaTeX 源码（如 \\frac、$...$）或裸露的 Markdown 记号。`
  )
}

function toOpenAIContent(msg) {
  const parts = []
  const textAttachments = (msg.attachments || []).filter((a) => a.content)
  let text = msg.text || ''
  for (const a of textAttachments) {
    const snippet = String(a.content).slice(0, 12000)
    text += `\n\n【附件资料：${a.name}】\n${snippet}`
  }
  if (text) parts.push({ type: 'text', text })
  for (const a of (msg.attachments || []).filter((x) => x.dataUrl)) {
    parts.push({ type: 'image_url', image_url: { url: a.dataUrl } })
  }
  if (!parts.length) return ''
  if (parts.length === 1 && parts[0].type === 'text') return parts[0].text
  return parts
}

function historyToApiMessages(history) {
  const out = [{ role: 'system', content: buildSystemPrompt() }]
  const recent = (history || [])
    .filter((m) => !m.loading && m.text && (m.role === 'user' || m.role === 'ai'))
    .slice(-20)
  for (const m of recent) {
    if (m.role === 'user') out.push({ role: 'user', content: toOpenAIContent(m) })
    else out.push({ role: 'assistant', content: m.text })
  }
  return out
}

/**
 * 估算一次请求实际发送的上下文 token 数（系统提示词 + 最近 20 条消息 + 附件文字）。
 * 上游返回 usage 时以 usage 为准，这里只作为未返回 usage / 发送前的兜底估算。
 */
export function estimateContextTokens(history) {
  let total = 0
  for (const msg of historyToApiMessages(history)) {
    total += 4
    if (typeof msg.content === 'string') {
      total += estimateTokens(msg.content)
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (part?.type === 'text') total += estimateTokens(part.text)
        else if (part?.type === 'image_url') total += 1000 // 图片按常见视觉模型单图折算
      }
    }
  }
  return total
}

/**
 * 读取一次补全响应（SSE 流式或普通 JSON）。
 * - 正文增量 → onToken；思考 / 推理增量 → onThinking，都按到达顺序实时回调。
 * - 思考来源：delta.reasoning_content（DeepSeek / 通义 / 硅基流动等）、delta.reasoning（OpenRouter 等）、
 *   delta.thinking，以及混在 content 里的 <think>…</think> 标签（Ollama / 部分开源模型）。
 */
async function consumeCompletionStream(res, onToken, onThinking) {
  const contentType = res.headers.get('content-type') || ''
  let turnText = ''
  let thinkingText = ''
  const toolCalls = []
  let usageRaw = null

  const emitThinking = (chunk) => {
    if (!chunk) return
    thinkingText += chunk
    onThinking && onThinking(chunk)
  }
  const emitText = (chunk) => {
    if (!chunk) return
    turnText += chunk
    onToken && onToken(chunk)
  }

  // <think>…</think> 标签拆分：标签可能被切在两个 chunk 之间，用 tagBuf 暂存可能的半个标签
  const OPEN_TAG = '<think>'
  const CLOSE_TAG = '</think>'
  let tagBuf = ''
  let inThinkTag = false
  const partialTagLen = (s, tag) => {
    const max = Math.min(s.length, tag.length - 1)
    for (let n = max; n > 0; n--) {
      if (s.endsWith(tag.slice(0, n))) return n
    }
    return 0
  }
  const pushContent = (chunk) => {
    let buf = tagBuf + chunk
    tagBuf = ''
    for (;;) {
      if (!inThinkTag) {
        const i = buf.indexOf(OPEN_TAG)
        if (i >= 0) {
          if (i > 0) emitText(buf.slice(0, i))
          buf = buf.slice(i + OPEN_TAG.length)
          inThinkTag = true
          continue
        }
        const keep = partialTagLen(buf, OPEN_TAG)
        if (keep) {
          if (buf.length > keep) emitText(buf.slice(0, buf.length - keep))
          tagBuf = buf.slice(buf.length - keep)
        } else if (buf) {
          emitText(buf)
        }
        return
      }
      const j = buf.indexOf(CLOSE_TAG)
      if (j >= 0) {
        if (j > 0) emitThinking(buf.slice(0, j))
        buf = buf.slice(j + CLOSE_TAG.length)
        inThinkTag = false
        continue
      }
      const keep = partialTagLen(buf, CLOSE_TAG)
      if (keep) {
        if (buf.length > keep) emitThinking(buf.slice(0, buf.length - keep))
        tagBuf = buf.slice(buf.length - keep)
      } else if (buf) {
        emitThinking(buf)
      }
      return
    }
  }
  const flushContent = () => {
    if (!tagBuf) return
    if (inThinkTag) emitThinking(tagBuf)
    else emitText(tagBuf)
    tagBuf = ''
  }
  const reasoningOf = (d) => {
    if (typeof d?.reasoning_content === 'string' && d.reasoning_content) return d.reasoning_content
    if (typeof d?.reasoning === 'string' && d.reasoning) return d.reasoning
    if (typeof d?.thinking === 'string' && d.thinking) return d.thinking
    return ''
  }

  if (contentType.includes('text/event-stream') || contentType.includes('text/plain')) {
    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let doneFlag = false
    while (!doneFlag) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() || ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue
        const dataStr = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed
        if (!dataStr) continue
        if (dataStr === '[DONE]') { doneFlag = true; break }
        let json
        try { json = JSON.parse(dataStr) } catch { continue }
        if (json.error) throw new Error(json.error.message || '模型流式返回错误')
        // 流式 usage：OpenAI 兼容接口在最后一个 chunk 里返回（choices 为空数组）
        if (json.usage && typeof json.usage === 'object') usageRaw = json.usage
        const delta = json.choices?.[0]?.delta || json.choices?.[0]?.message || {}
        const reasoning = reasoningOf(delta)
        if (reasoning) emitThinking(reasoning)
        if (typeof delta.content === 'string' && delta.content) pushContent(delta.content)
        if (Array.isArray(delta.tool_calls)) {
          delta.tool_calls.forEach((tc, idx) => {
            const pos = tc.index ?? idx
            if (!toolCalls[pos]) toolCalls[pos] = { id: '', type: 'function', function: { name: '', arguments: '' } }
            if (tc.id) toolCalls[pos].id = tc.id
            if (tc.function?.name) toolCalls[pos].function.name += tc.function.name
            if (tc.function?.arguments) toolCalls[pos].function.arguments += tc.function.arguments
          })
        }
      }
    }
    flushContent()
  } else {
    const json = await res.json()
    if (json.usage && typeof json.usage === 'object') usageRaw = json.usage
    const msg = json.choices?.[0]?.message || {}
    const reasoning = reasoningOf(msg)
    if (reasoning) emitThinking(reasoning)
    if (typeof msg.content === 'string' && msg.content) pushContent(msg.content)
    flushContent()
    if (Array.isArray(msg.tool_calls)) {
      msg.tool_calls.forEach((tc, idx) => { toolCalls[idx] = tc })
    }
  }
  return { turnText, thinkingText, validCalls: toolCalls.filter(Boolean), usage: parseUsage(usageRaw) }
}

/**
 * 远端大模型对话（SSE 流式输出、思考过程流式输出、多模态图片、Function Calling 工具执行循环）。
 * 返回 { text, thinking, stats }：thinking 为模型思考过程（推理模型才有），stats 记录耗时、token 与缓存命中。
 */
export async function chatWithRemoteAI(history, { signal, onToken, onThinking, onToolResult, modelOverride } = {}) {
  const model = modelOverride || settings.ai.model
  const apiMessages = historyToApiMessages(history)
  let fullText = ''
  let fullThinking = ''
  let toolSummaryText = ''
  const isReasoner = /reasoner/i.test(model)
  let toolsEnabled = !isReasoner
  const webSearchOn = !!settings.ai.webSearch
  const emitThinking = (chunk) => {
    if (!chunk) return
    fullThinking += chunk
    onThinking && onThinking(chunk)
  }
  let retryWithoutToolsDone = false
  // 部分服务商不识别 stream_options，返回 400 时自动去掉并重试
  let includeUsage = true
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
  let firstTokenAt = 0
  const emitToken = (chunk) => {
    if (!firstTokenAt && chunk) firstTokenAt = now()
    onToken && onToken(chunk)
  }
  const totals = { promptTokens: 0, completionTokens: 0, cachedTokens: null, usageRounds: 0 }
  let contextTokens = 0

  // 推理模型（如 deepseek-reasoner）不支持工具调用：开启在线搜索时先检索一次，把结果作为上下文注入
  if (webSearchOn && !toolsEnabled) {
    const lastUser = [...(history || [])].reverse().find((m) => m.role === 'user')
    const q = String(lastUser?.text || '').trim()
    if (q) {
      try {
        const sq = toSearchQuery(q)
        const sr = await searchWeb(sq, { count: 5, signal })
        if (sr.ok && sr.results.length) {
          apiMessages.splice(1, 0, {
            role: 'system',
            content: `【联网搜索结果】以下是刚检索到的网页资料，请结合它们回答并注明来源：\n${formatSearchResultsText(sq, sr.results)}`,
          })
        }
      } catch (e) {
        if (e?.name === 'AbortError') throw e
      }
    }
  }

  for (let calls = 0; calls < 4; ) {
    const body = { model, messages: apiMessages, stream: true }
    if (includeUsage) body.stream_options = { include_usage: true }
    if (!isReasoner) body.temperature = Number(settings.ai.temperature) || 0.7
    if (toolsEnabled) {
      body.tools = webSearchOn ? [...TOOL_DEFINITIONS, WEB_SEARCH_TOOL] : TOOL_DEFINITIONS
      body.tool_choice = 'auto'
    }

    let res = await fetchApi(endpointUrl(), 'POST', authHeaders(), body, signal)
    if (!res.ok && res.status === 400) {
      const errText = await readErrorBody(res)
      if (includeUsage && /stream_options|include_usage|unknown.*(field|parameter)|unrecognized|extra.*field/i.test(errText)) {
        includeUsage = false
        continue
      }
      if (toolsEnabled && !retryWithoutToolsDone && /tool|function|tools|choice/i.test(errText)) {
        toolsEnabled = false
        retryWithoutToolsDone = true
        continue
      }
      throw new Error(`AI 服务返回错误（400）：${errText}`)
    }
    await ensureOk(res)
    calls += 1

    const { turnText, validCalls, usage } = await consumeCompletionStream(res, emitToken, emitThinking)
    fullText += (fullText && turnText ? '\n\n' : '') + turnText
    if (usage) {
      totals.usageRounds += 1
      totals.promptTokens += usage.promptTokens
      totals.completionTokens += usage.completionTokens
      if (typeof usage.cachedTokens === 'number') {
        totals.cachedTokens = (totals.cachedTokens || 0) + usage.cachedTokens
      }
      // 当前上下文大小 = 最后一轮实际发送的 prompt + 该轮输出
      contextTokens = usage.promptTokens + usage.completionTokens
    }

    if (validCalls.length) {
      const roundToolMessages = []
      const normalizedCalls = validCalls.map((tc) => ({
        id: tc.id || 'call_' + Math.random().toString(36).slice(2, 10),
        type: 'function',
        function: { name: tc.function.name, arguments: tc.function.arguments || '{}' },
      }))
      for (let i = 0; i < validCalls.length; i++) {
        const tc = validCalls[i]
        const id = normalizedCalls[i].id
        const fnName = tc.function?.name
        let args = {}
        try { args = JSON.parse(tc.function?.arguments || '{}') } catch {}
        let result
        try {
          result = await executeToolboxTool(fnName, args)
          result.ok = true
        } catch (e) {
          result = { text: '执行失败：' + (e?.message || e), ok: false }
        }
        toolSummaryText += (toolSummaryText ? '\n' : '') + result.text
        onToolResult && onToolResult({ id, name: fnName, args, ok: result.ok, text: result.text, card: result.card })
        roundToolMessages.push({ role: 'tool', tool_call_id: id, content: result.text })
      }
      apiMessages.push({ role: 'assistant', content: turnText || null, tool_calls: normalizedCalls })
      apiMessages.push(...roundToolMessages)
      continue
    }
    break
  }

  const finalText = (fullText || toolSummaryText || '已完成操作。').trim()
  const endedAt = now()
  const hasUsage = totals.usageRounds > 0
  const stats = {
    source: 'remote',
    model,
    durationMs: Math.max(0, Math.round(endedAt - startedAt)),
    ttftMs: firstTokenAt ? Math.max(0, Math.round(firstTokenAt - startedAt)) : 0,
    promptTokens: hasUsage ? totals.promptTokens : 0,
    completionTokens: hasUsage ? totals.completionTokens : estimateTokens(finalText),
    cachedTokens: hasUsage ? totals.cachedTokens : null,
    contextTokens: contextTokens || 0,
    estimated: !hasUsage,
    rounds: totals.usageRounds || 1,
  }
  return { text: finalText, thinking: fullThinking.trim(), stats }
}

/* ==================== 本地智能引擎（未配置 Key 时开箱即用） ==================== */
const CN_NUM = { 零: 0, 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 半: 0.5 }
function parseCnNum(s) {
  if (!s) return 0
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s)
  if (s === '十') return 10
  if (s.length === 1) return CN_NUM[s] ?? 0
  if (s.startsWith('十')) return 10 + (CN_NUM[s.slice(1)] || 0)
  if (s.includes('十')) {
    const [a, b] = s.split('十')
    return (CN_NUM[a] || 1) * 10 + (CN_NUM[b] || 0)
  }
  return CN_NUM[s] || 0
}

function extractSeconds(text) {
  let total = 0
  const re = /(\d+(?:\.\d+)?|[一二两三四五六七八九十]{1,3}|半)\s*(小时|钟头|分钟|分|秒)/g
  let m
  while ((m = re.exec(text))) {
    const v = parseCnNum(m[1])
    if (m[2] === '小时' || m[2] === '钟头') total += v * 3600
    else if (m[2] === '分钟' || m[2] === '分') total += v * 60
    else total += v
  }
  return Math.round(total)
}

function summarizeAttachmentText(name, content, question) {
  const text = String(content || '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  const sents = text.split(/(?<=[。！？!?；;.])/u).map((s) => s.trim()).filter((s) => s.length > 6)
  const kw = question.replace(/总结|概括|要点|一下|请|帮|我|这份|这个|文件|内容|附件/g, '').trim()
  const scoreSent = (s, idx) => {
    let sc = 10 - idx * 0.3
    if (kw && s.includes(kw.slice(0, 2))) sc += 6
    if (s.length >= 15 && s.length <= 80) sc += 3
    return sc
  }
  const top = sents
    .map((s, i) => ({ s, i, sc: scoreSent(s, i) }))
    .sort((a, b) => b.sc - a.sc)
    .slice(0, Math.min(4, sents.length))
    .sort((a, b) => a.i - b.i)
  return `已为你阅读并提取《${name}》的核心内容（原文约 ${text.length} 字）：\n\n${top.map((t, i) => `${i + 1}. ${t.s}`).join('\n')}${top.length ? '' : '\n- ' + text.slice(0, 160)}`
}

async function localSmartReply(question, attachments, { signal, onToken, onToolResult, webSearch = false }) {
  const q = (question || '').trim()
  let reply = ''
  const toolResults = []
  const runTool = async (name, args = {}) => {
    const r = await executeToolboxTool(name, args)
    r.ok = true
    toolResults.push(r)
    onToolResult && onToolResult({ name, args, ok: true, text: r.text, card: r.card })
    return r
  }

  // 1. 附件总结优先
  const textAtt = (attachments || []).find((a) => a.content)
  if (textAtt && /总结|概括|要点|摘要|讲了什么|归纳/.test(q)) {
    reply = summarizeAttachmentText(textAtt.name, textAtt.content, q) + '\n\n小提示：接入大模型后可获得更深入、自由追问的解析。'
  } else if (/暂停.*(计时|倒计时)/.test(q)) {
    await runTool('pause_timer')
    reply = '计时器已帮你暂停。需要继续或重新计时，随时说一声「开始计时」即可。'
  } else if (/重置.*(计时|倒计时)|取消.*(计时|倒计时)|停止.*(计时|倒计时)/.test(q)) {
    await runTool('reset_timer')
    reply = '计时器已重置，随时可以开始下一轮计时。'
  } else if (/(计时|倒计时|限时)/.test(q) && !/打开|调出|启动|查看/.test(q)) {
    const sec = extractSeconds(q)
    if (sec > 0) {
      const r = await runTool('start_timer', { mode: 'countdown', seconds: sec })
      reply = `已为你启动 **${formatSeconds(sec)}** 倒计时！\n\n- 计时在后台持续运行，切换页面也不会停\n- 最后 30 秒数字变红提醒，到点自动响铃\n- 点击主页的计时胶囊可随时暂停或取消\n\n${r.text}`
    } else if (q.includes('正计时') || q.includes('计时')) {
      await runTool('start_timer', { mode: 'countup' })
      reply = '已启动**正计时**，开始记录课堂活动用时。结束后点击主页计时胶囊即可暂停。'
    }
  } else if (/点名|抽\s*(一|1|两|2|\d+)\s*(个|位|名)?\s*(同学|学生|人)?|抽\s*(个|位|名)?\s*(同学|学生|人)|谁(来)?回答/.test(q) && !/打开.*点名/.test(q)) {
    const cm = q.match(/(\d+)\s*(个|名|位)?\s*(同学|学生|人)/)
    const count = cm ? Number(cm[1]) : (q.includes('几') ? 3 : (q.includes('两') ? 2 : 1))
    const r = await runTool('roll_call', { count })
    const names = r.card?.students?.map((s) => `**${s.num} 号 ${s.name}**`).join('、') || ''
    reply = `🎲 命运选中的是：${names}！\n\n请起立回答，其他人也可以在心里默答，等一会儿一起核对。`
  } else if (/深色|暗黑|夜间|黑暗/.test(q) && /模式|主题|外观|切换|调成|换成/.test(q)) {
    await runTool('set_theme', { theme: 'dark' })
    reply = '已将界面切换为**深色模式**，更适合暗一点的投影环境。'
  } else if (/浅色|白天|亮色/.test(q) && /模式|主题|外观|切换|调成|换成/.test(q)) {
    await runTool('set_theme', { theme: 'light' })
    reply = '已将界面切换为**浅色模式**。'
  } else if (/(广播|大字|全屏展示|大屏显示|白板|黑板|板书|随机分组|分小组|积分|积分榜|分贝|音量)/.test(q)) {
    reply = '这个工具已经从工具箱里移除了，目前保留的是**随机点名**、**课堂计时器**和**天气实况**。\n\n需要的话可以直接说：「随机点名」「帮我倒计时 5 分钟」「今天天气怎么样」。'
  } else if (/天气/.test(q)) {
    const r = await runTool('get_weather')
    const card = r.card
    if (card && card.type === 'weather') {
      const advice = card.temp < 5
        ? '气温偏低，出门做操和放学时记得穿好外套，注意保暖！'
        : card.code >= 51
          ? '今天有降水，体育课和户外活动建议改为室内活动，教室地面湿滑，走路小心。'
          : card.temp >= 15 && card.temp <= 28 && card.code < 3
            ? '温度舒适、天气晴好，非常适合课间户外活动和大课间锻炼！'
            : '请根据天气情况合理安排课间活动，及时增减衣物。'
      reply = `${r.text}\n\n🌤 **课堂小建议**：${advice}`
    } else {
      reply = r.text
    }
  } else if (/什么课|哪些课|课程表|课表/.test(q) && !/打开/.test(q)) {
    const r = await runTool('get_schedule', { day: q.includes('明天') ? 'tomorrow' : 'today' })
    reply = r.text
  } else if (/打开|调出|启动/.test(q)) {
    if (/计时/.test(q)) { await runTool('open_tool', { toolId: 'timer' }); reply = '已打开「课堂计时器」。' }
    else if (/点名/.test(q)) { await runTool('open_tool', { toolId: 'roll-call' }); reply = '已打开「随机点名」。' }
    else if (/天气/.test(q)) { await runTool('open_tool', { toolId: 'weather' }); reply = '已打开「天气实况」。' }
    else if (/文件|资料|课件/.test(q)) { executeToolboxTool('navigate_to', { view: 'files' }); reply = '已切换到「文件管理」页面。' }
    else if (/设置/.test(q)) { executeToolboxTool('navigate_to', { view: 'settings' }); reply = '已切换到「设置」页面。' }
    else if (/工具箱|工具/.test(q)) { executeToolboxTool('navigate_to', { view: 'tools' }); reply = '已切换到「工具箱」页面。' }
    else if (/主页|首页/.test(q)) { executeToolboxTool('navigate_to', { view: 'home' }); reply = '已回到「主页」。' }
    else if (/课程表|课表/.test(q)) { reply = '「班级课程表」面板已从工具箱移除，当前课程与下一节课的提示仍显示在主页顶部。' }
  } else if (/^(你好|您好|hi|hello|在吗|早上好|下午好)/i.test(q)) {
    reply = `你好呀！我是班级 AI 助手，很高兴为你服务！\n\n我现在处于**本地智能模式**（无需联网和密钥即可使用）。你可以直接对我说：\n\n- 「帮我倒计时 5 分钟」「暂停计时」「打开计时器」\n- 「随机点名」或「抽 3 人」\n- 「切换到深色模式」\n- 「今天有什么课」「今天天气怎么样」「打开天气实况」\n\n也可以在「设置 → AI 大模型服务」填入 API Key，解锁大模型的自由问答、多模态识图和无限创作能力。`
  } else if (webSearch) {
    // 本地模式 + 在线搜索：直接检索并列出参考资料，不依赖大模型
    const sq = toSearchQuery(q)
    const sr = await searchWeb(sq, { count: 5, signal })
    if (sr.ok && sr.results.length) {
      onToolResult && onToolResult({
        name: 'web_search',
        args: { query: sq },
        ok: true,
        text: `联网搜索：${sq}（${sr.results.length} 条）`,
        card: { type: 'web-search', query: sq, results: sr.results },
      })
      reply =
        `🔎 已为你联网搜索「${q}」，找到 ${sr.results.length} 条参考资料：\n\n` +
        sr.results.map((r, i) => `${i + 1}. **${r.title}**\n${r.snippet || ''}\n${r.url}`).join('\n\n') +
        '\n\n小提示：接入大模型后，我可以把这些资料整理成更完整的答案。'
    } else {
      reply = `我尝试联网搜索「${q}」，但暂时没有拿到结果（${sr.error || '无结果'}）。\n\n可以换个关键词再试，或在「设置 → AI 大模型服务」接入大模型后再使用在线搜索。`
    }
  } else {
    reply = `我收到了你的问题：「${q.slice(0, 60)}」。\n\n当前未配置在线大模型 API Key，我正处于**本地智能模式**，可以直接帮你控制大屏工具（计时、点名、切主题、打开页面）和查询天气、课表。\n\n✨ **想要我回答所有学科问题、看图识板书、批改作文吗？**\n前往「设置 → AI 大模型服务」：\n1. 选择 DeepSeek、通义千问或智谱（GLM-4-Flash 官方免费）\n2. 填入 API Key（自动保存在本机，不上传）\n3. 点击「测试连接」通过后，我就能秒变全科大模型助手啦！`
  }

  // 命中了分支但没生成内容（例如「限时」这类没有时长的说法），兜底给一句通用回复
  if (!reply) {
    reply = `我收到了你的问题：「${q.slice(0, 60)}」。\n\n可以试试说得更具体一些，例如：「帮我倒计时 5 分钟」「随机点名」「今天天气怎么样」「打开天气实况」。`
  }

  if (attachments?.some((a) => a.dataUrl) && !textAtt) {
    reply += '\n\n提示：已收到你上传的图片。本地智能模式暂不支持图像识别，在设置中接入支持视觉的模型（如 GLM-4V-Flash、Qwen-VL、GPT-4o）后即可识别板书与图片内容。'
  }

  const tokens = reply.match(/[\s\S]{1,4}/g) || []
  for (let i = 0; i < tokens.length; i++) {
    if (signal?.aborted) return { aborted: true, text: reply }
    onToken && onToken(tokens[i])
    await new Promise((r) => setTimeout(r, 18))
  }
  return { aborted: false, text: reply }
}

/**
 * 统一 AI 入口：优先调用远端大模型；未配置 Key 时走本地智能模式。
 */
export async function sendAiMessage(history, { signal, onToken, onThinking, onToolResult, modelOverride, forceLocal = false } = {}) {
  const lastUser = [...history].reverse().find((m) => m.role === 'user')
  const useLocal = forceLocal || (!settings.ai.apiKey.trim() && settings.ai.preset !== 'ollama')
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (useLocal) {
    const res = await localSmartReply(lastUser?.text || '', lastUser?.attachments || [], {
      signal,
      onToken,
      onToolResult,
      webSearch: !!settings.ai.webSearch,
    })
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const text = String(res?.text || '')
    return {
      ...res,
      stats: {
        source: 'local',
        model: 'local',
        durationMs: Math.max(0, Math.round(endedAt - startedAt)),
        ttftMs: 0,
        promptTokens: 0,
        completionTokens: estimateTokens(text),
        cachedTokens: null,
        contextTokens: 0,
        estimated: true,
        rounds: 1,
      },
    }
  }
  const res = await chatWithRemoteAI(history, { signal, onToken, onThinking, onToolResult, modelOverride })
  return { aborted: false, text: res.text, thinking: res.thinking || '', stats: res.stats }
}

export async function testAiConnection({ silentSignal } = {}) {
  const started = performance.now()
  const model = settings.ai.model
  const body = { model, messages: [{ role: 'user', content: '你好，请用一句话确认你已经成功连接班级 AI 工具箱。' }], stream: false, max_tokens: 80 }
  if (!/reasoner/i.test(model)) body.temperature = 0.5
  const res = await fetchApi(endpointUrl(), 'POST', authHeaders(), body, silentSignal)
  await ensureOk(res)
  const json = await res.json()
  const content = json.choices?.[0]?.message?.content?.trim() || '连接成功，模型已正常响应。'
  return { ok: true, latencyMs: Math.round(performance.now() - started), model, reply: content }
}

/**
 * 获取上游模型列表与模型能力（含上游声明的思考档位元数据）。
 * 兼容 OpenAI 风格 { data: [{ id, ... }] } 以及 { models: [...] }，并解析常见的档位字段。
 */
export async function fetchRemoteModelCatalog({ signal } = {}) {
  const res = await fetchApi(endpointUrl('/models'), 'GET', authHeaders(), undefined, signal)
  await ensureOk(res)
  const json = await res.json()
  const rawList = Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : Array.isArray(json) ? json : []
  const ids = []
  const catalog = {}
  for (const item of rawList) {
    if (typeof item === 'string') {
      if (item) ids.push(item)
      continue
    }
    const id = item?.id || item?.name || item?.model
    if (!id) continue
    const sid = String(id)
    ids.push(sid)
    const efforts = parseUpstreamEfforts(item)
    const contextWindow = parseContextWindow(item)
    const entry = {}
    if (efforts && efforts.length) {
      entry.efforts = efforts
      entry.source = 'upstream'
    }
    if (contextWindow) entry.contextWindow = contextWindow
    if (Object.keys(entry).length) catalog[sid] = { ...entry, updatedAt: Date.now() }
  }
  ids.sort()
  return { ids, catalog }
}

export async function fetchRemoteModels(opts) {
  const { ids } = await fetchRemoteModelCatalog(opts)
  return ids
}

export { speak }
