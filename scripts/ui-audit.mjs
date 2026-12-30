import fs from 'node:fs'
const APP_URL = process.env.APP_URL || 'http://127.0.0.1:5188'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
async function step(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('PASS:', name) }
  catch (e) { results.push({ name, ok: false }); console.error('FAIL:', name, '->', e.message) }
}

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
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300))
  return r.result?.value
}
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('.screenshots/' + name + '.png', Buffer.from(r.data, 'base64'))
}
const clickText = (sel, txt) => ev("(() => { const el=[...document.querySelectorAll('" + sel + "')].find(e=>e.textContent.includes(" + JSON.stringify(txt) + ")); if(el){el.click(); return true} return false })()")
const sendAi = async (text) => {
  await ev("(() => { const el=document.querySelector('textarea.dock-input'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el," + JSON.stringify(text) + "); el.dispatchEvent(new Event('input',{bubbles:true})); return !!el })()")
  await sleep(150)
  await ev("document.querySelector('.send-btn')?.click()")
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1080, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url: APP_URL })
await sleep(2200)
await ev("localStorage.clear(); indexedDB.deleteDatabase('aitab-files-db'); true")
await send('Page.reload')
await sleep(2500)

async function checkOverflow(label) {
  const data = await ev("(() => { const win = document.querySelector('.app-window').getBoundingClientRect(); const out = []; const scope = document.querySelector('.sheet-mask') || document.querySelector('.view') || document.querySelector('.app-window'); for (const el of scope.querySelectorAll('*')) { const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden' || st.position === 'fixed') continue; if (el.classList.contains('deco') || el.closest('.deco, .chips, .cat-row, .hot-cities, .model-menu, .popmenu, .plus-menu')) continue; let p = el.parentElement, clipped = false; while (p && p !== scope) { const ps = getComputedStyle(p); if (ps.overflowX === 'auto' || ps.overflowX === 'scroll' || ps.overflowX === 'hidden') { clipped = true; break } p = p.parentElement } if (clipped) continue; const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue; if (r.right > win.right + 3 || r.left < win.left - 3) out.push({ tag: el.tagName, cls: String(el.className).slice(0,40), right: Math.round(r.right - win.right) }); } return out.slice(0, 8); })()")
  return data.length
}

await step('A 主页与深色模式切换布局无横向溢出', async () => {
  if (await checkOverflow('home-light') > 0) throw new Error('主页浅色有元素超出窗口边界')
  await clickText('.sb-item', 'AI 助手')
  await sleep(900)
  await sendAi('切换到深色模式')
  for (let i = 0; i < 20; i++) { if ((await ev("document.documentElement.getAttribute('data-theme')")) === 'dark') break; await sleep(250) }
  const theme = await ev("document.documentElement.getAttribute('data-theme')")
  if (theme !== 'dark') throw new Error('AI 切换深色模式未生效: ' + theme)
  await clickText('.sb-item', '主页')
  await sleep(800)
  await checkOverflow('home-dark')
  await shot('audit-home-dark')
  await clickText('.sb-item', 'AI 助手')
  await sleep(800)
  await sendAi('切换到浅色模式')
  for (let i = 0; i < 20; i++) { if ((await ev("document.documentElement.getAttribute('data-theme')")) === 'light') break; await sleep(250) }
})

await step('B AI 会话历史持久化与恢复（刷新页面后恢复完整消息）', async () => {
  await clickText('.sb-item', 'AI 助手')
  await sleep(800)
  await sendAi('出 5 道分数加减法练习题')
  for (let i = 0; i < 40; i++) { if (await ev("!document.querySelector('.stop-btn') && [...document.querySelectorAll('.ai-bubble')].some(b=>b.textContent.includes('参考答案'))")) break; await sleep(250) }
  await sleep(500)
  const preBadge = await ev("document.querySelector('.h-count')?.textContent")
  console.log('  刷新前历史角标:', preBadge)
  if (!preBadge || Number(preBadge) < 1) throw new Error('生成完成后未写入历史角标')
  await send('Page.reload')
  await sleep(2300)
  await clickText('.sb-item', 'AI 助手')
  await sleep(900)
  await ev("document.querySelector('.history-btn, .head-actions .round-btn')?.click()")
  await sleep(700)
  const cnt = await ev("document.querySelectorAll('.history-item').length")
  if (!cnt) throw new Error('历史抽屉为空，历史未持久化')
  await ev("document.querySelector('.history-item')?.click()")
  await sleep(600)
  const hasFrac = await ev("[...document.querySelectorAll('.ai-bubble')].some(b=>b.textContent.includes('参考答案'))")
  if (!hasFrac) throw new Error('恢复的历史会话未还原完整 AI 回复内容')
})

await step('C 主页推荐 AI chip 自动跳转并提问', async () => {
  await clickText('.sb-item', '主页')
  await sleep(800)
  await ev("document.querySelector('.ai-chip')?.click()")
  await sleep(3500)
  const onAi = await ev("!!document.querySelector('.ai-view')")
  const lastTxt = await ev("[...document.querySelectorAll('.ai-bubble')].map(b=>b.textContent).join(' ')")
  if (!onAi || !lastTxt.includes('5 道')) throw new Error('AI chip 未触发跨页自动提问')
})

await step('D 三个工具逐一打开检查溢出与核心交互', async () => {
  await clickText('.sb-item', '工具箱')
  await sleep(800)
  const names = ['随机点名', '课堂计时器', '天气实况']
  for (const n of names) {
    await clickText('.tool-grid .tool-card', n)
    await sleep(900)
    const openTitle = await ev("document.querySelector('.sheet-title')?.textContent")
    if (!openTitle || !openTitle.includes(n)) throw new Error('工具未正确打开: ' + n)
    const ov = await checkOverflow('tool:' + n)
    if (ov > 0) throw new Error(n + ' 面板存在横向溢出元素 ' + ov)
    if (n === '随机点名') {
      // 组件库 #7 机械键帽：点一下开始滚动，再点一下揭晓
      await ev("document.querySelector('.rc-keycap-row .c-keycap')?.click()")
      await sleep(700)
      await ev("document.querySelector('.rc-keycap-row .c-keycap')?.click()")
      await sleep(700)
      const chips = await ev("document.querySelectorAll('.hist-chip').length")
      if (!chips) throw new Error('点名后历史记录为空')
    }
    if (n === '课堂计时器') {
      await clickText('.mode-tab', '倒计时')
      await sleep(400)
      await clickText('.preset-chips .chip', '5 分钟')
      await sleep(1200)
      const capsule = await ev("!!document.querySelector('.tm-capsule .c-live-capsule')")
      if (!capsule) throw new Error('计时灵动岛未渲染')
    }
    await clickText('.sheet-mask button', '返回')
    await sleep(450)
  }
  await shot('audit-tools-grid')
})

await step('E 窗口最小化为桌面胶囊并恢复', async () => {
  await ev("document.querySelector('.win-btn[aria-label*=最小化]')?.click()")
  await sleep(500)
  const hasCapsule = await ev("!!document.querySelector('.dock-capsule')")
  if (!hasCapsule) throw new Error('最小化后未出现桌面悬浮胶囊')
  await ev("document.querySelector('.dock-capsule')?.click()")
  await sleep(500)
  const restored = await ev("!document.querySelector('.app-window').classList.contains('is-closed')")
  if (!restored) throw new Error('点击胶囊未能恢复窗口')
})

console.log('未捕获页面异常:', exceptions.length, exceptions.slice(0, 3))
ws.close()
const fails = results.filter((r) => !r.ok)
console.log('========== 审计汇总: ' + (results.length - fails.length) + '/' + results.length + ' 通过 ==========')
process.exit(fails.length ? 1 : 0)