const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const targets = await (await fetch('http://127.0.0.1:9333/json')).json()
const page = targets.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pending = new Map()
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result) }
})
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300))
  return r.result?.value
}
await send('Page.enable')
await send('DOM.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1080, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url: 'http://127.0.0.1:5188' })
await sleep(2600)
await ev("localStorage.removeItem('aitab-settings-v1'); true")
await send('Page.reload')
await sleep(2500)
// 1. 上传 docx
await ev("[...document.querySelectorAll('.sb-item')].find(e=>e.textContent.includes('文件'))?.click()")
await sleep(1500)
let doc = await send('DOM.getDocument', { depth: 0 })
let q = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' })
await send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: ['E:/Ai/tare/aitab/scripts/sample-lesson.docx'] })
await sleep(1500)
await ev("(() => { const el=document.querySelector('.searchbox input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'sample-lesson.docx'); el.dispatchEvent(new Event('input',{bubbles:true})); return true })()")
await sleep(600)
await ev("document.querySelector('.file-row, .file-card')?.click()")
for (let i = 0; i < 40; i++) {
  const ok = await ev("document.querySelector('.drawer')?.textContent?.includes('白鹭洲湿地研学课程目标教案')")
  if (ok) break
  await sleep(300)
}
const hasDocx = await ev("document.querySelector('.drawer')?.textContent?.includes('白鹭洲湿地研学课程目标教案') && document.querySelector('.drawer')?.textContent?.includes('水质酸碱度')")
console.log('DOCX 浏览器内 mammoth 解析预览:', hasDocx ? 'PASS' : 'FAIL')
if (!hasDocx) {
  console.log('drawer text sample:', await ev("document.querySelector('.drawer')?.textContent?.slice(0, 400)"))
  process.exit(1)
}
// 2. AI 图片附件上传与发送
await ev("document.querySelector('.drawer-head .icon-btn')?.click()")
await sleep(400)
await ev("[...document.querySelectorAll('.sb-item')].find(e=>e.textContent.includes('AI 助手'))?.click()")
await sleep(1000)
const inputsInfo = await ev("[...document.querySelectorAll('input[type=file]')].map(e=>e.accept)")
console.log('AI file inputs:', inputsInfo)
doc = await send('DOM.getDocument', { depth: -1 })
const allIn = await send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type=file]' })
let imgNode = null
for (const nid of allIn.nodeIds) {
  const desc = await send('DOM.describeNode', { nodeId: nid })
  const attrs = desc.node.attributes || []
  const acc = attrs[attrs.indexOf('accept') + 1] || ''
  if (acc.includes('image')) { imgNode = nid; break }
}
if (!imgNode) throw new Error('未找到图片 input')
await send('DOM.setFileInputFiles', { nodeId: imgNode, files: ['E:/Ai/tare/aitab/.screenshots/audit-home-dark.png'] })
await sleep(1500)
const thumbCount = await ev("document.querySelectorAll('img').length")
await ev("document.querySelector('textarea.dock-input')?.click()")
await ev("(() => { const el=document.querySelector('textarea.dock-input'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'看看这张图'); el.dispatchEvent(new Event('input',{bubbles:true})); return true })()")
await sleep(200)
await ev("document.querySelector('.send-btn')?.click()")
await sleep(3000)
const bubbles = await ev("[...document.querySelectorAll('.ai-bubble')].map(b=>b.textContent.slice(0,60))")
const imgsInMsgs = await ev("document.querySelectorAll('.msg-list img, [class*=user] img').length")
console.log('AI 图片消息发送结果: 气泡=', JSON.stringify(bubbles), '图片缩略图数=', imgsInMsgs)
if (bubbles.length < 1) { console.log('FAIL: AI 图片消息未发送'); process.exit(1) }
console.log('PASS: DOCX 与图片附件测试完成')
ws.close()
process.exit(0)