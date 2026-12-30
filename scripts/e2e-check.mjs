import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const APP_URL = process.env.APP_URL || 'http://127.0.0.1:5188'
const CDP_PORT = Number(process.env.CDP_PORT || 9333)
const ROOT = process.cwd()

// ---------- 本地 OpenAI 兼容 Mock 服务（故意不带 CORS 头，用来验证 /__ai_relay 代理回退） ----------
const aiStats = { chatCalls: 0, modelCalls: 0, lastModels: [], sawToolRole: false, sseTokenCalls: 0 }
const mockServer = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/__stats') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(aiStats))
    return
  }
  if (req.method === 'GET' && req.url === '/v1/models') {
    aiStats.modelCalls++
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'mock-teacher-v1', object: 'model' }] }))
    return
  }
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      aiStats.chatCalls++
      const body = JSON.parse(raw || '{}')
      aiStats.lastModels.push({ model: body.model, hasTools: !!body.tools, stream: body.stream, msgCount: body.messages?.length })
      if (body.stream) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
        const sendChunk = (delta, finish_reason = null) => {
          res.write('data: ' + JSON.stringify({ id: 'chatcmpl-mock', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta, finish_reason }] }) + '\n\n')
        }
        const lastRole = body.messages?.[body.messages.length - 1]?.role
        if (lastRole === 'tool') {
          aiStats.sawToolRole = true
          const toolResult = body.messages[body.messages.length - 1].content || ''
          const parts = ['收到！', '我已经为你完成了大屏操作：', '\n\n', toolResult, '\n\n', '还需要其他课堂工具帮助吗？']
          let i = 0
          const tick = () => {
            if (i < parts.length) { sendChunk({ content: parts[i++] }); setTimeout(tick, 25) }
            else { sendChunk({}, 'stop'); res.write('data: [DONE]\n\n'); res.end() }
          }
          setTimeout(tick, 30)
        } else {
          const lastUser = [...(body.messages || [])].reverse().find((m) => m.role === 'user')
          const uTxt = typeof lastUser?.content === 'string' ? lastUser.content : JSON.stringify(lastUser?.content || '')
          const isRoll = uTxt.includes('点名') || uTxt.includes('抽')
          const fnName = isRoll ? 'roll_call' : 'start_timer'
          const argStr = JSON.stringify(isRoll ? { count: 1 } : { mode: 'countdown', minutes: 3 })
          const half = Math.floor(argStr.length / 2)
          sendChunk({ role: 'assistant', content: null, tool_calls: [{ index: 0, id: 'call_mock_001', type: 'function', function: { name: fnName, arguments: argStr.slice(0, half) } }] })
          setTimeout(() => {
            sendChunk({ tool_calls: [{ index: 0, function: { arguments: argStr.slice(half) } }] })
            setTimeout(() => { sendChunk({}, 'tool_calls'); res.write('data: [DONE]\n\n'); res.end() }, 20)
          }, 20)
        }
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ id: 'cmpl-test', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: '你好！我是已连接的在线大模型，测试连接成功。' }, finish_reason: 'stop' }] }))
    })
    return
  }
  res.writeHead(404)
  res.end('not found')
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.seq = 0
    this.pending = new Map()
    this.consoleErrors = []
    this.exceptions = []
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.exceptions.push(JSON.stringify(msg.params.exceptionDetails).slice(0, 600))
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const txt = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')
        this.consoleErrors.push(txt.slice(0, 500))
      }
    })
  }
  async send(method, params = {}) {
    await this.ready
    const id = ++this.seq
    const p = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }))
    this.ws.send(JSON.stringify({ id, method, params }))
    return p
  }
  async ev(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error('页面脚本执行出错: ' + JSON.stringify(r.exceptionDetails).slice(0, 400))
    return r.result?.value
  }
  async waitFor(expr, timeoutMs = 12000, label = expr) {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      try { if (await this.ev(expr)) return true } catch {}
      await sleep(250)
    }
    throw new Error('等待超时: ' + label)
  }
  async shot(name) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' })
    const p = path.join(ROOT, '.screenshots', name + '.png')
    fs.writeFileSync(p, Buffer.from(r.data, 'base64'))
    console.log('  [截图]', p)
  }
  close() { this.ws.close() }
}

const results = []
async function step(name, fn) {
  const t0 = Date.now()
  try {
    await fn()
    results.push({ name, ok: true })
    console.log('PASS:', name, '(' + (Date.now() - t0) + 'ms)')
  } catch (e) {
    results.push({ name, ok: false, error: e.message })
    console.error('FAIL:', name, '->', e.message)
  }
}

const setInputJs = (selectorExpr, value) => `(() => {
  const el = ${selectorExpr};
  if (!el) return false;
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : (el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype);
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`

const clickByText = (selector, text) => `(() => {
  const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
  const el = els.find(e => e.textContent.includes(${JSON.stringify(text)}));
  if (el) { el.click(); return true; } return false;
})()`

async function main() {
  await new Promise((r) => mockServer.listen(18099, '127.0.0.1', r))
  console.log('Mock AI server listening on 18099')
  const sampleFile = path.join(ROOT, 'scripts', '研学活动通知样例.txt')
  fs.writeFileSync(sampleFile, '关于开展秋季科技馆研学的通知。各位同学：本周五上午九点我们班集体前往市科技馆开展研学活动。请大家携带笔记本记录三种有趣的物理现象，中午自备午餐与水壶，下午四点返回学校。班主任提醒：过马路听从指挥，注意安全。', 'utf8')

  const targets = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json')).json()
  const pageTarget = targets.find((t) => t.type === 'page')
  const cdp = new CDP(pageTarget.webSocketDebuggerUrl)
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('DOM.enable')
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp.send('Page.navigate', { url: APP_URL })
  await sleep(2000)
  await cdp.ev("(() => { localStorage.clear(); indexedDB.deleteDatabase('aitab-files-db'); return true })()")
  await cdp.send('Page.reload')
  await sleep(2600)

  await step('01 主页加载与实时天气（和风优先，失败自动降级）', async () => {
    await cdp.waitFor("!!document.querySelector('.app-window')")
    await cdp.waitFor("(() => { const d = document.querySelector('.weather-desc'); return d && !['加载中…','点击刷新重试'].includes(d.textContent.trim()) })()", 15000, '天气加载')
    const w = await cdp.ev("({ temp: document.querySelector('.weather-temp')?.textContent, desc: document.querySelector('.weather-desc')?.textContent, meta: document.querySelector('.weather-meta')?.textContent })")
    console.log('  天气数据:', JSON.stringify(w))
    if (!w.temp || w.temp.includes('--')) throw new Error('天气温度未显示')
    await sleep(600)
    await cdp.shot('e2e-01-home')
  })

  await step('02 AI 本地智能模式：流式输出 + 真实控制计时与点名', async () => {
    await cdp.ev(clickByText('.sb-item', 'AI 助手'))
    await cdp.waitFor("!!document.querySelector('textarea.dock-input')")
    await cdp.ev(setInputJs("document.querySelector('textarea.dock-input')", '帮我倒计时 5 分钟'))
    await cdp.ev("document.querySelector('.send-btn')?.click()")
    await cdp.waitFor("(() => { const bs = [...document.querySelectorAll('.ai-bubble')]; return bs.some(b => b.textContent.includes('05:00')) && !document.querySelector('.stop-btn') })()", 12000, '本地计时回复')
    const rollSend = await cdp.ev(setInputJs("document.querySelector('textarea.dock-input')", '随机点名'))
    await cdp.ev("document.querySelector('.send-btn')?.click()")
    await sleep(3500)
    const info = await cdp.ev("({ bubbles: document.querySelectorAll('.ai-bubble').length, text: [...document.querySelectorAll('.ai-bubble')].map(b=>b.textContent.slice(0,80)), capsule: document.querySelector('.timer-capsule')?.textContent || null })")
    console.log('  AI本地对话:', JSON.stringify(info))
    if (info.bubbles < 2) throw new Error('AI 回复气泡数量不足: ' + info.bubbles)
    await cdp.shot('e2e-02-ai-local')
  })

  await step('03 工具箱 3 工具渲染、点名与计时灵动岛', async () => {
    await cdp.ev(clickByText('.sb-item', '工具箱'))
    await cdp.waitFor("document.querySelectorAll('.tool-grid .tool-card').length >= 3", 8000, '3个工具卡片')
    // 随机点名：组件库 #7 机械键帽，点一下开始、再点一下揭晓
    await cdp.ev(clickByText('.tool-grid .tool-card', '随机点名'))
    await sleep(700)
    await cdp.ev("document.querySelector('.rc-keycap-row .c-keycap')?.click()")
    await sleep(900)
    await cdp.shot('e2e-03-rollcall')
    await cdp.ev("document.querySelector('.rc-keycap-row .c-keycap')?.click()")
    await sleep(700)
    const hist = await cdp.ev("document.querySelectorAll('.hist-chip').length")
    if (!hist) throw new Error('点名后历史记录为空')
    await cdp.ev(clickByText('.sheet-mask button', '返回'))
    await sleep(500)
    // 课堂计时器：倒计时 5 分钟 + 灵动进度岛
    await cdp.ev(clickByText('.tool-grid .tool-card', '课堂计时器'))
    await sleep(700)
    await cdp.ev(clickByText('.mode-tab', '倒计时'))
    await sleep(400)
    await cdp.ev(clickByText('.preset-chips .chip', '5 分钟'))
    await sleep(1500)
    const capsule = await cdp.ev("(() => { const r = document.querySelector('.tm-capsule .c-live-capsule'); return r ? { title: r.querySelector('.lc-title')?.textContent, eta: r.querySelector('.lc-eta')?.textContent } : null })()")
    console.log('  计时灵动岛:', JSON.stringify(capsule))
    if (!capsule) throw new Error('计时灵动岛未渲染')
    await cdp.shot('e2e-03-timer')
    await cdp.ev(clickByText('.sheet-mask button', '返回'))
    await sleep(400)
    // 天气实况
    await cdp.ev(clickByText('.tool-grid .tool-card', '天气实况'))
    await sleep(2500)
    const wt = await cdp.ev("!!document.querySelector('.sheet-body .wt-hero, .sheet-body .metric-grid, .sheet-body section')")
    if (!wt) throw new Error('天气面板内容未渲染')
    await cdp.shot('e2e-03-weather')
    await cdp.ev(clickByText('.sheet-mask button', '返回'))
    await sleep(400)
  })

  await step('04 文件管理：IndexedDB 种子、真实上传 txt、AI 总结联动', async () => {
    await cdp.ev(clickByText('.sb-item', '文件'))
    await sleep(1800)
    const rowCount = await cdp.ev("document.querySelectorAll('.file-row, .file-card').length")
    console.log('  文件条目渲染数:', rowCount)
    if (!rowCount) throw new Error('未渲染出种子文件')
    await cdp.shot('e2e-04-files')
    // 通过 CDP 给上传 input 设置本地文件
    const doc = await cdp.send('DOM.getDocument', { depth: 0 })
    const qInp = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' })
    if (!qInp.nodeId) throw new Error('未找到文件上传 input')
    await cdp.send('DOM.setFileInputFiles', { nodeId: qInp.nodeId, files: [sampleFile] })
    await sleep(1500)
    const uploadedVisible = await cdp.ev("document.body.textContent.includes('研学活动通知样例')")
    if (!uploadedVisible) {
      await cdp.ev("(() => { const els=[...document.querySelectorAll('input[type=file]')]; return els.map(e=>e.outerHTML) })()").then(r => console.log('  file inputs:', r))
    }
    // 搜索定位该文件确保可见（组件库 #21 展开工具条：先点放大镜展开，再输入）
    await cdp.ev("document.querySelector('.files-toolbar .td-search')?.click()")
    await sleep(500)
    await cdp.ev(setInputJs("document.querySelector('.files-toolbar .td-in')", '研学活动通知样例'))
    await sleep(800)
    const foundUploaded = await cdp.ev("document.body.textContent.includes('研学活动通知样例')")
    if (!foundUploaded) throw new Error('上传的 txt 未出现在列表/搜索结果中')
    await cdp.ev("document.querySelector('.file-row')?.click() || document.querySelector('.file-card')?.click()")
    await cdp.waitFor("!!document.querySelector('.drawer')", 6000, '文件预览抽屉')
    await sleep(1000)
    await cdp.shot('e2e-05-file-preview')
    const clickedAskAi = await cdp.ev(clickByText('button', '问 AI'))
    if (!clickedAskAi) throw new Error('预览抽屉里没找到「问 AI」按钮')
    await cdp.waitFor("document.querySelectorAll('.ai-bubble').length > 0", 8000, '问AI跳转')
    await cdp.waitFor("(() => { const bs=[...document.querySelectorAll('.ai-bubble')]; return bs.length && bs.at(-1).textContent.length > 40 && !document.querySelector('.stop-btn') })()", 15000, 'AI 文件总结完成')
    const summaryText = await cdp.ev("[...document.querySelectorAll('.ai-bubble')].at(-1).textContent")
    console.log('  AI 对上传文件的总结片段:', summaryText.slice(0, 120))
    if (!summaryText.includes('科技馆') && !summaryText.includes('研学')) throw new Error('AI 总结未包含上传文件的真实内容关键词')
    await cdp.shot('e2e-06-file-ai-summary')
  })

  await step('05 设置页：AI 配置渲染与真实开关生效', async () => {
    await cdp.ev(clickByText('.sb-item', '设置'))
    await sleep(900)
    const baseInput = await cdp.ev("!!document.querySelector('input[list=\"aitab-model-datalist\"]') || document.body.textContent.includes('接口地址 Base URL')")
    if (!baseInput) throw new Error('未找到 Base URL 配置项')
    await cdp.shot('e2e-07-settings')
    // 点击「减弱动态效果」开关测试真实生效
    await cdp.ev("(() => { const rows=[...document.querySelectorAll('.set-row')]; const r=rows.find(x=>x.textContent.includes('减弱动态效果')); r?.querySelector('.switch')?.click(); return true })()")
    await sleep(300)
    const rmOn = await cdp.ev("document.documentElement.classList.contains('reduce-motion')")
    await cdp.ev("(() => { const rows=[...document.querySelectorAll('.set-row')]; const r=rows.find(x=>x.textContent.includes('减弱动态效果')); r?.querySelector('.switch')?.click(); return true })()")
    if (!rmOn) throw new Error('减弱动效开关未应用到 html.reduce-motion')
  })

  await step('06 真实远端大模型 SSE 流式 + Function Calling + CORS 代理回退', async () => {
    await cdp.ev("(() => { const s=JSON.parse(localStorage.getItem('aitab-settings-v1')||'{}'); s.ai={...(s.ai||{}),preset:'custom',baseUrl:'http://127.0.0.1:18099/v1',apiKey:'sk-mock-key',model:'mock-teacher-v1'}; localStorage.setItem('aitab-settings-v1',JSON.stringify(s)); location.reload(); return true })()")
    await sleep(2600)
    const status = await cdp.ev("document.querySelector('.status')?.textContent")
    console.log('  标题栏状态:', status)
    // 进设置测试非流式连接
    await cdp.ev(clickByText('.sb-item', '设置'))
    await sleep(800)
    await cdp.ev(clickByText('button', '测试连接'))
    await cdp.waitFor("document.body.textContent.includes('连接成功') || document.body.textContent.includes('连接未成功')", 12000, '测试连接返回')
    const testOk = await cdp.ev("document.body.textContent.includes('连接成功')")
    if (!testOk) throw new Error('Mock 测试连接失败: ' + await cdp.ev("document.querySelector('.test-result')?.textContent"))
    // 进 AI 页测试 SSE + tool_calls 循环
    await cdp.ev(clickByText('.sb-item', 'AI 助手'))
    await sleep(900)
    await cdp.ev(setInputJs("document.querySelector('textarea.dock-input')", '请帮我设置课堂计时'))
    await cdp.ev("document.querySelector('.send-btn')?.click()")
    await cdp.waitFor("(() => { const bs=[...document.querySelectorAll('.ai-bubble')]; return bs.length && bs.at(-1).textContent.includes('收到！') && !document.querySelector('.stop-btn') })()", 15000, '远端工具调用后流式总结')
    await sleep(500)
    await cdp.shot('e2e-08-remote-ai-toolcall')
    const stats = await (await fetch('http://127.0.0.1:18099/__stats')).json()
    console.log('  Mock AI 统计:', JSON.stringify(stats))
    if (!stats.sawToolRole) throw new Error('Mock 服务未收到 tool 角色回传，Function Calling 循环未闭环')
    if (!stats.lastModels.some((m) => m.hasTools)) throw new Error('请求中未携带 tools 定义')
  })

  // 汇总运行时异常（过滤预期的 CORS 直连失败日志）
  const realConsoleErrors = cdp.consoleErrors.filter((t) => !/CORS|ERR_FAILED|Failed to load resource|favicon/i.test(t))
  console.log('页面未捕获异常数:', cdp.exceptions.length)
  if (cdp.exceptions.length) console.log('异常详情:', cdp.exceptions.slice(0, 5))
  console.log('非 CORS 类 console.error 数:', realConsoleErrors.length)
  if (realConsoleErrors.length) console.log('console.error:', realConsoleErrors.slice(0, 8))

  cdp.close()
  mockServer.close()
  const failed = results.filter((r) => !r.ok)
  console.log('\n========== 汇总: ' + (results.length - failed.length) + '/' + results.length + ' 通过 ==========')
  process.exit(failed.length ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(2) })