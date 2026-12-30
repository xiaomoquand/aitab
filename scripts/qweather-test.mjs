import http from 'node:http'
import crypto from 'node:crypto'

const APP_URL = process.env.APP_URL || 'http://127.0.0.1:5188'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const TEST_API_KEY = 'QW_TEST_KEY_ABCD1234'
const TEST_KID = 'KID1234567'
const TEST_ISS = 'Q12345ABCD'
const TEST_SUB = 'PROJ123456'
const kp = crypto.generateKeyPairSync('ed25519')
const privateKeyPem = kp.privateKey.export({ type: 'pkcs8', format: 'pem' })
const publicKeyObj = kp.publicKey

let corsEnabled = true
const stats = { requests: [], failures: [] }

function verifyAuth(req) {
  const apiKey = req.headers['x-qw-api-key']
  const auth = req.headers['authorization']
  if (apiKey && auth) return '同时出现了 API Key 与 Bearer Token（混用了认证方式）'
  if (apiKey) {
    if (apiKey !== TEST_API_KEY) return 'API Key 不匹配: ' + apiKey
    return null
  }
  if (auth) {
    if (!auth.startsWith('Bearer ')) return 'Authorization 不是 Bearer 格式'
    const token = auth.slice(7)
    const parts = token.split('.')
    if (parts.length !== 3) return 'JWT 不是三段式'
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    if (header.alg !== 'EdDSA') return 'JWT alg 不是 EdDSA'
    if (header.kid !== TEST_KID) return 'JWT kid 不匹配: ' + header.kid
    if ('typ' in header) return 'JWT Header 包含 typ 字段（文档警告不建议包含）'
    if (payload.iss !== TEST_ISS) return 'JWT iss 不匹配: ' + payload.iss
    if (payload.sub !== TEST_SUB) return 'JWT sub 不是项目ID或不匹配: ' + payload.sub
    const nowSec = Math.floor(Date.now() / 1000)
    if (payload.iat > nowSec) return 'JWT iat 晚于当前时间'
    if (payload.exp <= nowSec || payload.exp - payload.iat > 86400) return 'JWT exp 超出范围'
    const ok = crypto.verify(null, Buffer.from(parts[0] + '.' + parts[1]), publicKeyObj, Buffer.from(parts[2], 'base64url'))
    if (!ok) return 'Ed25519 签名验签失败'
    return null
  }
  return '未提供任何鉴权头'
}

const server = http.createServer((req, res) => {
  const origin = req.headers.origin
  if (corsEnabled) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'authorization, x-qw-api-key, content-type')
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
  const u = new URL(req.url, 'http://localhost')
  if (u.pathname === '/__stats') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(stats)); return }
  if (u.pathname === '/__set-cors') { corsEnabled = u.searchParams.get('on') === '1'; res.writeHead(200); res.end('ok'); return }
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  stats.requests.push(u.pathname + '?' + u.searchParams.toString())
  const authErr = verifyAuth(req)
  if (authErr) {
    stats.failures.push({ path: u.pathname, reason: authErr, origin: origin || 'no-origin(via-relay)' })
    res.writeHead(401)
    res.end(JSON.stringify({ error: { status: 401, title: 'Unauthorized', detail: 'Invalid credentials' } }))
    return
  }
  if (u.pathname === '/geo/v2/city/lookup') {
    const q = u.searchParams.get('location') || ''
    const name = q.includes('朝阳') ? '朝阳' : q.includes('成都') ? '成都' : '北京'
    const id = name === '北京' ? '101010100' : '101010300'
    res.writeHead(200)
    res.end(JSON.stringify({ code: '200', location: [{ name, id, lat: name === '成都' ? '30.5728' : '39.9042', lon: name === '成都' ? '104.0668' : '116.4074', adm1: name === '成都' ? '四川省' : '北京市', adm2: name === '朝阳' ? '北京' : name, country: '中国', tz: 'Asia/Shanghai' }], refer: { sources: ['QWeather'], license: ['QWeather Developers License'] } }))
    return
  }
  if (u.pathname.startsWith('/weather/v1/current/')) {
    res.writeHead(200)
    res.end(JSON.stringify({
      metadata: { tag: 'mocktag', attributions: ['https://developer.qweather.com/attribution.html'] },
      validTime: '2026-12-26T14:45Z',
      condition: { text: '少云', code: '102' },
      temperature: { value: 23.6, unit: '°C' },
      feelsLike: { value: 24.1, unit: '°C' },
      humidity: 0.68,
      wind: { direction: { degree: 226, compass: 'sw' }, speed: { value: 3.2, unit: 'm/s' }, scale: 2 },
      precipitation: { amount: { value: 0, unit: 'mm' }, type: 'none' },
    }))
    return
  }
  if (u.pathname.startsWith('/weather/v1/daily/')) {
    res.writeHead(200)
    res.end(JSON.stringify({
      metadata: { tag: 'mocktag', attributions: ['https://developer.qweather.com/attribution.html'] },
      days: [{ temperatureMax: { value: 27.4, unit: '°C' }, temperatureMin: { value: 16.8, unit: '°C' }, daytime: { condition: { text: '少云', code: '102' } } }],
    }))
    return
  }
  res.writeHead(404)
  res.end(JSON.stringify({ error: { status: 404, title: 'Not Found', detail: 'path not found' } }))
})

await new Promise((r) => server.listen(18098, '127.0.0.1', r))
console.log('Mock QWeather server listening on 18098')

const targets = await (await fetch('http://127.0.0.1:9333/json')).json()
const page = targets.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pending = new Map()
const exceptions = []
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result) }
  else if (m.method === 'Runtime.exceptionThrown') exceptions.push(JSON.stringify(m.params.exceptionDetails).slice(0, 400))
})
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400))
  return r.result?.value
}
const setInput = (sel, value) => ev("(() => { const el=document.querySelector(" + JSON.stringify(sel) + "); if(!el) return false; const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p,'value').set.call(el," + JSON.stringify(value) + "); el.dispatchEvent(new Event('input',{bubbles:true})); return true })()")
const clickText = (sel, txt) => ev("(() => { const el=[...document.querySelectorAll('" + sel + "')].find(e=>e.textContent.includes(" + JSON.stringify(txt) + ")); if(el){el.click(); return true} return false })()")
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); (await import('node:fs')).writeFileSync('.screenshots/' + name + '.png', Buffer.from(r.data, 'base64')) }
async function waitFor(expr, timeout = 12000, label = '') { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await ev(expr)) return } catch {} await sleep(250) } throw new Error('超时: ' + (label || expr)) }

const results = []
async function step(name, fn) { try { await fn(); results.push(1); console.log('PASS:', name) } catch (e) { results.push(0); console.error('FAIL:', name, '->', e.message) } }

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1080, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url: APP_URL })
await sleep(2200)
await ev("localStorage.clear(); true")
await send('Page.reload')
await sleep(2400)

await step('1 设置页填写 API Host 与 API Key 并测试连接（CORS 开启，直连）', async () => {
  await clickText('.sb-item', '设置')
  await waitFor("document.body.textContent.includes('天气接口（和风天气）')")
  const filledHost = await setInput('input[placeholder="https://xxxxxxxx.xy.qweatherapi.com"]', 'http://127.0.0.1:18098')
  const filledKey = await setInput('input[placeholder*="API KEY"]', TEST_API_KEY)
  if (!filledHost || !filledKey) throw new Error('未找到 API Host 或 API Key 输入框')
  await sleep(200)
  await clickText('button', '测试天气接口')
  await waitFor("!!document.querySelector('.weather-card-ok, .test-result.ok') && [...document.querySelectorAll('.test-result.ok')].some(e=>e.textContent.includes('24'))", 15000, '和风测试成功结果')
  await sleep(300)
  const r = await fetch('http://127.0.0.1:18098/__stats').then((x) => x.json())
  console.log('  请求数:', r.requests.length, '失败鉴权:', JSON.stringify(r.failures))
  if (r.failures.length) throw new Error('Mock 记录到鉴权错误: ' + JSON.stringify(r.failures))
})

await step('2 主页天气卡显示和风返回的真实字段与来源归因链接', async () => {
  await clickText('.sb-item', '主页')
  await waitFor("document.querySelector('.weather-desc')?.textContent?.includes('少云')", 12000, '主页少云天气')
  const w = await ev("({ temp: document.querySelector('.weather-temp')?.textContent, desc: document.querySelector('.weather-desc')?.textContent, meta: document.querySelector('.weather-meta')?.textContent, extra: document.querySelector('.weather-extra')?.textContent, attr: document.querySelector('.home-weather-attr a')?.href, attrText: document.querySelector('.home-weather-attr')?.textContent })".replace('?', ''))
  console.log('  主页天气数据:', JSON.stringify(w))
  if (w.temp !== '24°' || !w.meta.includes('最高 27°') || !w.meta.includes('最低 17°') || !w.extra.includes('68%')) throw new Error('字段映射不符合预期: ' + JSON.stringify(w))
  if (!w.attr.includes('attribution') || !w.attrText.includes('和风天气')) throw new Error('缺少可见的和风归因链接')
  await shot('qweather-home-live')
})

await step('3 城市搜索走和风 GeoAPI 并可选具体区县', async () => {
  await ev("document.querySelector('.weather-city-btn')?.click()")
  await sleep(500)
  await setInput('.city-modal .city-input-row input', '朝阳')
  await clickText('.city-modal .city-input-row button', '搜索')
  await waitFor("document.querySelectorAll('.city-result-item').length >= 1 || document.body.textContent.includes('天气已切换为')", 8000, '城市搜索结果或自动选中')
  await sleep(1500)
  const cityLabel = await ev("document.querySelector('.weather-city-btn')?.textContent")
  console.log('  切换后城市标签:', cityLabel)
  if (!cityLabel.includes('朝阳')) throw new Error('城市未切换为朝阳')
})

await step('4 错误密钥时显示文档对应的 401 友好提示', async () => {
  await clickText('.sb-item', '设置')
  await sleep(700)
  await setInput('input[placeholder*="API KEY"]', 'WRONG_KEY')
  await sleep(200)
  await clickText('button', '测试天气接口')
  await waitFor("[...document.querySelectorAll('.test-result.err')].some(e=>e.textContent.includes('401'))", 12000, '401错误提示')
})

await step('5 JWT（Ed25519）模式：浏览器 WebCrypto 签名通过官方格式验签', async () => {
  await clickText('button', 'JWT 认证（文档推荐）')
  await sleep(300)
  await setInput('input[placeholder*="kid"]', TEST_KID)
  await setInput('input[placeholder*="iss"]', TEST_ISS)
  await setInput('input[placeholder*="sub"]', TEST_SUB)
  await setInput('textarea[placeholder*="PRIVATE KEY"]', privateKeyPem)
  await sleep(200)
  await fetch('http://127.0.0.1:18098/__stats').then(r => r.json()).then(s => { globalThis.__fBefore = s.failures.length })
  await clickText('button', '测试天气接口')
  await waitFor("[...document.querySelectorAll('.test-result.ok')].some(e=>e.textContent.includes('JWT'))", 15000, 'JWT测试成功')
  const st = await fetch('http://127.0.0.1:18098/__stats').then((x) => x.json())
  console.log('  JWT阶段鉴权失败数:', st.failures.length)
  const jwtFails = st.failures.filter((f) => f.reason.includes('JWT') || f.reason.includes('Ed25519') || f.reason.includes('混用'))
  if (jwtFails.length) throw new Error('JWT 格式或签名被服务端拒绝: ' + JSON.stringify(jwtFails))
  await ev("document.querySelector('.qweather-link')?.closest('section')?.scrollIntoView({ block: 'start' })")
  await sleep(400)
  await shot('qweather-settings-jwt')
})

await step('6 关闭 CORS 后自动回退本地 /__ai_relay 代理仍正常拉取', async () => {
  await fetch('http://127.0.0.1:18098/__set-cors?on=0')
  await ev("(() => { Object.keys(localStorage).filter(k=>k.startsWith('aitab-weather-cache:')).forEach(k=>localStorage.removeItem(k)); return true })()")
  await clickText('.sb-item', '主页')
  await waitFor("document.querySelector('.weather-desc')?.textContent?.includes('少云')", 15000, 'CORS关闭后经代理加载天气')
  const temp = await ev("document.querySelector('.weather-temp')?.textContent")
  console.log('  CORS关闭代理获取温度:', temp)
  if (temp !== '24°') throw new Error('代理回退温度不对: ' + temp)
})

await step('7 AI 天气工具读取和风数据并在回复中注明来源', async () => {
  await fetch('http://127.0.0.1:18098/__set-cors?on=1')
  await clickText('.sb-item', 'AI 助手')
  await sleep(900)
  await setInput('textarea.dock-input', '今天天气怎么样')
  await sleep(200)
  await ev("document.querySelector('.send-btn')?.click()")
  await waitFor("[...document.querySelectorAll('.ai-bubble')].some(b=>b.textContent.includes('和风天气'))", 12000, 'AI回复包含和风数据')
  const txt = await ev("[...document.querySelectorAll('.ai-bubble')].map(b=>b.textContent).join(' | ')")
  if (!txt.includes('少云')) throw new Error('AI 未返回和风天气文本')
  console.log('  AI 天气回复:', txt.slice(-180))
  await shot('qweather-ai-weather')
})

console.log('未捕获异常:', exceptions.length, exceptions.slice(0, 3))
ws.close()
server.close()
const failed = results.filter((r) => !r).length
console.log('========== 和风测试汇总: ' + (results.length - failed) + '/' + results.length + ' 通过 ==========')
process.exit(failed ? 1 : 0)