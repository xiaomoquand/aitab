import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/**
 * 外部自动翻页宏桥接：在本地 Windows 上枚举窗口、聚焦目标窗口（Word/WPS 等）并发送鼠标滚轮。
 * 计时循环在 Node 侧托管 PowerShell 子进程执行，浏览器切到后台或被最小化也不受节流影响。
 * 仅本地 npm start / vite preview 可用；公开部署的静态页面无法控制外部软件。
 */
function autoPagerMacroPlugin() {
  const macroScript = fileURLToPath(new URL('./tools/win-macro.ps1', import.meta.url))
  const macro = {
    running: false,
    hwnd: 0,
    title: '',
    proc: '',
    intervalMs: 5000,
    lines: 3,
    steps: 0,
    startedAt: 0,
    lastStepAt: 0,
    waitingFocus: false,
    focused: false,
    error: '',
  }
  let child = null
  let childBuf = ''
  let stopping = false

  function readBody(req) {
    return new Promise((resolve) => {
      let data = ''
      req.on('data', (c) => {
        data += c
        if (data.length > 1024 * 1024) req.destroy()
      })
      req.on('end', () => {
        try { resolve(JSON.parse(data || '{}')) } catch { resolve({}) }
      })
      req.on('error', () => resolve({}))
    })
  }

  function sendJson(res, status, payload) {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(payload))
  }

  function runOnce(args) {
    return new Promise((resolve) => {
      const c = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', macroScript, ...args],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      )
      let out = ''
      let err = ''
      c.stdout.on('data', (d) => (out += d.toString('utf8')))
      c.stderr.on('data', (d) => (err += d.toString('utf8')))
      c.on('error', (e) => resolve({ out: '', err: String(e?.message || e) }))
      c.on('close', () => resolve({ out, err }))
    })
  }

  function parseLastJson(text) {
    const lines = String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    for (let i = lines.length - 1; i >= 0; i--) {
      try { return JSON.parse(lines[i]) } catch {}
    }
    return null
  }

  function stopMacro() {
    stopping = true
    if (child) {
      try { child.kill() } catch {}
      child = null
    }
    macro.running = false
    macro.waitingFocus = false
  }

  function handleLine(line) {
    let msg
    try { msg = JSON.parse(line) } catch { return }
    if (!msg || typeof msg !== 'object') return
    if (msg.event === 'ready') {
      macro.focused = !!msg.focused
      macro.error = ''
    } else if (msg.event === 'target') {
      // 跟随模式：记录当前焦点窗口（供状态展示与手动翻页使用）
      macro.hwnd = Number(msg.hwnd) || 0
      macro.proc = String(msg.proc || '')
      macro.title = String(msg.title || '')
      macro.waitingFocus = false
    } else if (msg.event === 'step') {
      macro.steps = Number(msg.count) || macro.steps + 1
      macro.lastStepAt = Number(msg.at) || Date.now()
      macro.waitingFocus = false
    } else if (msg.event === 'waiting') {
      macro.waitingFocus = true
    } else if (msg.event === 'error' || msg.event === 'exit') {
      macro.error = msg.message || msg.reason || 'target-closed'
      macro.running = false
    }
  }

  async function handler(req, res, next) {
    if (!req.url || !req.url.startsWith('/__autopager/')) return next()
    const pathname = new URL(req.url, 'http://localhost').pathname
    try {
      if (pathname === '/__autopager/windows' && req.method === 'GET') {
        const { out, err } = await runOnce(['-Mode', 'list'])
        const parsed = parseLastJson(out)
        if (!parsed || !Array.isArray(parsed.windows)) {
          sendJson(res, 500, { ok: false, error: err || '无法枚举窗口', windows: [] })
          return
        }
        sendJson(res, 200, { ok: true, windows: parsed.windows, wheelLines: Number(parsed.wheelLines) || 3 })
        return
      }
      if (pathname === '/__autopager/status' && req.method === 'GET') {
        if (child && !child.killed) {
          try { process.kill(child.pid, 0) } catch {
            child = null
            macro.running = false
          }
        }
        sendJson(res, 200, { ok: true, state: { ...macro, bridge: true } })
        return
      }
      if (pathname === '/__autopager/start' && req.method === 'POST') {
        const body = await readBody(req)
        // 不传 hwnd 时进入「跟随当前焦点窗口」模式：不再需要预选目标窗口
        const wantHwnd = Number(body.hwnd)
        const fixedHwnd = Number.isFinite(wantHwnd) && wantHwnd > 0 ? Math.round(wantHwnd) : 0
        const intervalMs = Math.min(3600000, Math.max(500, Math.round(Number(body.intervalMs) || 5000)))
        const lines = Math.min(100, Math.max(1, Math.round(Number(body.lines) || 3)))
        stopMacro()
        stopping = false
        macro.hwnd = fixedHwnd
        macro.title = fixedHwnd ? String(body.title || '') : ''
        macro.proc = fixedHwnd ? String(body.proc || '') : ''
        macro.intervalMs = intervalMs
        macro.lines = lines
        macro.steps = 0
        macro.startedAt = Date.now()
        macro.lastStepAt = 0
        macro.waitingFocus = !fixedHwnd
        macro.focused = false
        macro.error = ''
        childBuf = ''
        const macroArgs = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', macroScript, '-Mode', fixedHwnd ? 'loop' : 'follow']
        if (fixedHwnd) macroArgs.push('-Hwnd', String(fixedHwnd))
        macroArgs.push('-IntervalMs', String(intervalMs), '-Lines', String(lines))
        const c = spawn('powershell.exe', macroArgs, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        child = c
        macro.running = true
        let stderrText = ''
        c.stdout.on('data', (d) => {
          childBuf += d.toString('utf8')
          const parts = childBuf.split(/\r?\n/)
          childBuf = parts.pop() || ''
          for (const line of parts) handleLine(line.trim())
        })
        c.stderr.on('data', (d) => (stderrText += d.toString('utf8')))
        c.on('error', (e) => {
          macro.error = 'powershell-failed: ' + String(e?.message || e)
          macro.running = false
        })
        c.on('close', (code) => {
          if (child === c) {
            child = null
            macro.running = false
            macro.waitingFocus = false
            if (!stopping && code) {
              macro.error = parseLastJson(stderrText)?.error || ('macro-exit-' + code)
            }
          }
        })
        sendJson(res, 200, { ok: true, state: { ...macro, bridge: true } })
        return
      }
      if (pathname === '/__autopager/stop' && req.method === 'POST') {
        stopMacro()
        macro.error = ''
        sendJson(res, 200, { ok: true, state: { ...macro, bridge: true } })
        return
      }
      if (pathname === '/__autopager/step' && req.method === 'POST') {
        const body = await readBody(req)
        const hwnd = Number(body.hwnd)
        const lines = Math.min(100, Math.max(1, Math.round(Number(body.lines) || 3)))
        const direction = Number(body.direction) < 0 ? -1 : 1
        const args = ['-Mode', 'step', '-Lines', String(lines), '-Direction', String(direction)]
        if (Number.isFinite(hwnd) && hwnd > 0) args.push('-Hwnd', String(Math.round(hwnd)))
        const { out, err } = await runOnce(args)
        const parsed = parseLastJson(out)
        if (!parsed) {
          sendJson(res, 500, { ok: false, error: err || 'step-failed' })
          return
        }
        sendJson(res, 200, parsed)
        return
      }
      sendJson(res, 404, { ok: false, error: 'not-found' })
    } catch (err) {
      sendJson(res, 500, { ok: false, error: String(err?.message || err) })
    }
  }

  return {
    name: 'aitab-autopager-macro',
    configureServer(server) {
      server.middlewares.use(handler)
      server.httpServer?.once('close', () => stopMacro())
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
      server.httpServer?.once('close', () => stopMacro())
    },
  }
}

/**
 * 开发期默认凭据：把 .env.local 里的和风天气 API Host / Key 通过同源端点提供给前端。
 * 仅在 `vite dev` 下生效（apply: 'serve'），生产构建与预览都不会挂载，密钥不会进入产物。
 */
function devCredentialsPlugin() {
  return {
    name: 'aitab-dev-credentials',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev_credentials', (req, res) => {
        const env = loadEnv(server.config.mode, server.config.root, '')
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(
          JSON.stringify({
            weather: {
              apiHost: env.QWEATHER_API_HOST || '',
              apiKey: env.QWEATHER_API_KEY || '',
            },
          }),
        )
      })
    },
  }
}

/**
 * 本地 AI 接口转发中间件：解决部分大模型服务商不允许浏览器跨域(CORS)直连的问题。
 * 前端优先直连服务商；若被浏览器 CORS 拦截，自动回退到同源 /__ai_relay 转发，并实时透传 SSE 流。
 */
function aiRelayPlugin() {
  const handler = async (req, res, next) => {
    if (!req.url || !req.url.startsWith('/__ai_relay')) return next()
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.end(JSON.stringify({ error: 'Method Not Allowed' }))
      return
    }
    try {
      const raw = await new Promise((resolve, reject) => {
        let data = ''
        req.on('data', (c) => {
          data += c
          if (data.length > 30 * 1024 * 1024) reject(new Error('请求体过大'))
        })
        req.on('end', () => resolve(data))
        req.on('error', reject)
      })
      const payload = JSON.parse(raw || '{}')
      // 非安全上下文（如局域网 IP http 访问）下浏览器 WebCrypto 不可用时的 Ed25519 签名回退
      if (payload.ed25519Sign) {
        const { privateKeyPem, signingInput } = payload.ed25519Sign
        try {
          const keyObj = crypto.createPrivateKey(String(privateKeyPem || ''))
          const sig = crypto.sign(null, Buffer.from(String(signingInput || ''), 'utf8'), keyObj)
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ signature: sig.toString('base64url') }))
        } catch (e) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: { message: 'Ed25519 私钥解析失败：' + (e?.message || '') } }))
        }
        return
      }
      const target = String(payload.url || '')
      if (!/^https?:\/\//i.test(target) || target.includes('169.254.169.254')) {
        res.statusCode = 400
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: { message: '不合法的目标接口地址' } }))
        return
      }
      const method = String(payload.method || 'POST').toUpperCase() === 'GET' ? 'GET' : 'POST'
      const headers = method === 'GET' ? {} : { 'content-type': 'application/json' }
      if (payload.headers && typeof payload.headers === 'object') {
        for (const [k, v] of Object.entries(payload.headers)) {
          if (v && typeof v === 'string') headers[k.toLowerCase()] = v
        }
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 180000)
      req.on('close', () => {
        if (!res.writableEnded) controller.abort()
      })
      const upstream = await fetch(target, {
        method,
        headers,
        body: method === 'GET' ? undefined : JSON.stringify(payload.body || {}),
        signal: controller.signal,
      })
      clearTimeout(timer)
      res.statusCode = upstream.status
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json')
      res.setHeader('Cache-Control', 'no-cache')
      res.setHeader('Connection', 'keep-alive')
      if (!upstream.body) {
        res.end(await upstream.text())
        return
      }
      const reader = upstream.body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        res.write(Buffer.from(value))
      }
      res.end()
    } catch (err) {
      if (!res.headersSent) {
        res.statusCode = 502
        res.setHeader('Content-Type', 'application/json')
      }
      res.end(JSON.stringify({ error: { message: '转发请求失败：' + (err?.message || String(err)) } }))
    }
  }
  return {
    name: 'aitab-ai-relay',
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }
}

/**
 * 小黑桌宠唤醒桥：aitab 息屏留宠模式的信号中转。
 * 前端息屏时 POST /arm；小黑桌宠补丁（渲染端注入脚本）每秒轮询 /state，
 * 息屏期间保持小黑可见（跳过它的全屏自动隐藏），点中小黑身体后 POST /wake；
 * 前端轮询 /state 发现 wakeTs > armedTs 即恢复界面。
 * POST /__petwake/raise：点小黑唤回工具箱——全屏应用（如 WPS 演示）盖住工具箱时，
 * 小黑仍在桌面上，点它即按「标题包含」把工具箱所在浏览器窗口拉回前台。
 * GET /__petwake/state | ANY /__petwake/arm | /disarm | /wake | POST /__petwake/raise
 */
function petWakePlugin() {
  const state = { armed: false, armedTs: 0, wakeTs: 0, raisedAt: 0, lastRaise: null }
  const macroScript = fileURLToPath(new URL('./tools/win-macro.ps1', import.meta.url))
  let raising = null

  function raiseWindow(matchTitle) {
    if (raising) return raising
    raising = new Promise((resolve) => {
      const c = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', macroScript, '-Mode', 'raise', '-MatchTitle', String(matchTitle || '班级 AI 工具箱')],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      )
      let out = ''
      let err = ''
      c.stdout.on('data', (d) => (out += d.toString('utf8')))
      c.stderr.on('data', (d) => (err += d.toString('utf8')))
      c.on('error', (e) => resolve({ ok: false, error: 'powershell-failed: ' + String(e?.message || e) }))
      c.on('close', () => {
        const lines = String(out || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
        for (let i = lines.length - 1; i >= 0; i--) {
          try { resolve(JSON.parse(lines[i])); return } catch {}
        }
        resolve({ ok: false, error: err || 'raise-failed' })
      })
    })
    return raising.finally(() => {
      raising = null
    })
  }

  async function handler(req, res, next) {
    if (!req.url || !req.url.startsWith('/__petwake/')) return next()
    const pathname = new URL(req.url, 'http://localhost').pathname
    const now = Date.now()
    if (pathname === '/__petwake/state' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(JSON.stringify({ ok: true, ...state, ts: now }))
      return
    }
    if (pathname === '/__petwake/raise' && (req.method === 'POST' || req.method === 'GET')) {
      const result = await raiseWindow('班级 AI 工具箱')
      state.raisedAt = now
      state.lastRaise = result
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(JSON.stringify({ ok: true, ...result, ts: now }))
      return
    }
    if (pathname === '/__petwake/arm') {
      state.armed = true
      state.armedTs = now
    } else if (pathname === '/__petwake/disarm') {
      state.armed = false
    } else if (pathname === '/__petwake/wake') {
      state.wakeTs = now
    } else {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ ok: false, error: 'not-found' }))
      return
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify({ ok: true, ...state, ts: now }))
  }
  return {
    name: 'aitab-pet-wake',
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }
}

export default defineConfig({
  plugins: [vue(), aiRelayPlugin(), devCredentialsPlugin(), autoPagerMacroPlugin(), petWakePlugin()],
  server: {
    host: true,
  },
})
