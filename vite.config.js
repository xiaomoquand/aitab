import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import nodePath from 'node:path'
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

/**
 * 本地磁盘只读桥：文件管理页「此电脑」模式的文件系统后端。
 * 浏览器无法直接枚举磁盘，这里经本地 vite 服务器用 Node fs 只读访问：
 * - GET /__fsbridge/drives   枚举本地磁盘 / U 盘 / 网络磁盘（PowerShell CIM，15s 缓存；失败时退回逐盘符探测）
 * - GET /__fsbridge/ls?path= 列目录（含大小 / 修改时间，目录在前、按中文名排序）
 * - GET /__fsbridge/raw?path= 流式返回文件内容（支持 HTTP Range，供视频拖动 / 下载 / 新窗口打开）
 * 全部只读，不提供任何写入 / 删除端点。
 */
function fsBridgePlugin() {
  const MIME = {
    '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.csv': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.log': 'text/plain; charset=utf-8', '.srt': 'text/plain; charset=utf-8',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
    '.svg': 'image/svg+xml', '.bmp': 'image/bmp', '.ico': 'image/x-icon',
    '.pdf': 'application/pdf',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.m4v': 'video/mp4', '.mov': 'video/quicktime',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.flac': 'audio/flac',
  }
  let driveCache = { ts: 0, drives: null }
  let psQuery = null

  function sendJson(res, status, payload) {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(payload))
  }

  function mimeOf(p) {
    return MIME[nodePath.extname(p).toLowerCase()] || 'application/octet-stream'
  }

  async function readDrives() {
    if (driveCache.drives && Date.now() - driveCache.ts < 15000) return driveCache.drives
    // Win32_LogicalDisk DriveType：2 可移动（U 盘）3 本地磁盘 4 网络 5 光驱 6 RAM 盘
    if (!psQuery) {
      psQuery = new Promise((resolve) => {
        const c = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command',
            '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-CimInstance -ClassName Win32_LogicalDisk | Select-Object DeviceID,DriveType,VolumeName,Size,FreeSpace | ConvertTo-Json -Compress'],
          { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
        )
        let out = ''
        c.stdout.on('data', (d) => (out += d.toString('utf8')))
        c.on('error', () => resolve(null))
        c.on('close', () => {
          try {
            const parsed = JSON.parse(out)
            const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : []
            resolve(arr.filter((d) => d && d.DeviceID).map((d) => ({
              letter: d.DeviceID.replace(/\\+$/, ''),
              type: Number(d.DriveType) || 0,
              volume: String(d.VolumeName || ''),
              size: Number(d.Size) || 0,
              free: Number(d.FreeSpace) || 0,
            })))
          } catch {
            resolve(null)
          }
        })
      }).finally(() => {})
      psQuery.catch(() => null)
    }
    let drives = await psQuery
    if (!drives || !drives.length) {
      // 兜底：逐盘符探测（拿不到类型信息，统一按本地磁盘展示）
      drives = []
      for (const ch of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
        try {
          const st = await fsp.stat(ch + ':\\')
          if (st.isDirectory()) drives.push({ letter: ch + ':', type: 3, volume: '', size: 0, free: 0 })
        } catch {}
      }
    }
    driveCache = { ts: Date.now(), drives }
    return drives
  }

  async function handler(req, res, next) {
    if (!req.url || !req.url.startsWith('/__fsbridge/')) return next()
    const u = new URL(req.url, 'http://localhost')
    const pathname = u.pathname
    try {
      if (pathname === '/__fsbridge/drives' && req.method === 'GET') {
        const drives = await readDrives()
        sendJson(res, 200, { ok: true, drives })
        return
      }
      if (pathname === '/__fsbridge/ls' && req.method === 'GET') {
        const p = u.searchParams.get('path') || ''
        if (!p) return sendJson(res, 400, { ok: false, error: '缺少 path 参数' })
        const st = await fsp.stat(p)
        if (!st.isDirectory()) return sendJson(res, 400, { ok: false, error: '不是文件夹' })
        const dirents = await fsp.readdir(p, { withFileTypes: true })
        const entries = []
        for (const d of dirents) {
          const full = nodePath.join(p, d.name)
          let size = 0
          let mtimeMs = 0
          try {
            const s = await fsp.stat(full)
            size = s.size
            mtimeMs = s.mtimeMs
          } catch {}
          entries.push({ name: d.name, path: full, isDir: d.isDirectory(), size, mtimeMs })
        }
        entries.sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name, 'zh-CN')))
        sendJson(res, 200, { ok: true, path: p, entries })
        return
      }
      if (pathname === '/__fsbridge/raw' && req.method === 'GET') {
        const p = u.searchParams.get('path') || ''
        const st = fs.statSync(p)
        if (!st.isFile()) return sendJson(res, 400, { ok: false, error: '不是文件' })
        const mime = mimeOf(p)
        const dl = u.searchParams.get('dl') === '1'
        if (dl) {
          res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(nodePath.basename(p)))
        }
        res.setHeader('Content-Type', mime)
        res.setHeader('Accept-Ranges', 'bytes')
        res.setHeader('Cache-Control', 'no-store')
        const range = req.headers.range
        if (range) {
          const m = /^bytes=(\d*)-(\d*)$/.exec(String(range))
          if (m) {
            let start = m[1] === '' ? 0 : parseInt(m[1], 10)
            let end = m[2] === '' ? st.size - 1 : Math.min(parseInt(m[2], 10), st.size - 1)
            if (isNaN(start) || start > end || start >= st.size) {
              res.statusCode = 416
              res.setHeader('Content-Range', 'bytes */' + st.size)
              res.end()
              return
            }
            res.statusCode = 206
            res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + st.size)
            res.setHeader('Content-Length', end - start + 1)
            fs.createReadStream(p, { start, end }).pipe(res)
            return
          }
        }
        res.statusCode = 200
        res.setHeader('Content-Length', st.size)
        const stream = fs.createReadStream(p)
        stream.on('error', () => res.destroy())
        stream.pipe(res)
        return
      }
      sendJson(res, 404, { ok: false, error: 'not-found' })
    } catch (err) {
      const code = err?.code === 'ENOENT' ? 404 : 400
      const msg = err?.code === 'ENOENT'
        ? '路径不存在'
        : err?.code === 'EACCES' || err?.code === 'EPERM'
          ? '没有访问权限'
          : (err?.code === 'EBUSY' || err?.code === 'EDEV')
            ? '设备未就绪（U 盘可能未挂载）'
            : (err?.message || '读取失败')
      sendJson(res, code, { ok: false, error: msg, code: err?.code || '' })
    }
  }

  return {
    name: 'aitab-fs-bridge',
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }
}

export default defineConfig({
  plugins: [vue(), aiRelayPlugin(), devCredentialsPlugin(), autoPagerMacroPlugin(), petWakePlugin(), fsBridgePlugin()],
  server: {
    host: true,
  },
})
