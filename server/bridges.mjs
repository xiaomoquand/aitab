/**
 * 共享本地桥接中间件（Vite 插件与 Electron 主进程共用）。
 *
 * 原先这四个处理器内联在 vite.config.js 的 dev/preview 插件里；
 * Electron 打包版需要同样的本地能力（AI 中继 / 自动翻页宏 / 小黑悬浮球唤醒 / 此电脑只读桥），
 * 因此抽出为独立的 connect 风格 handler 工厂：
 *   - Vite 侧：vite.config.js 把 handler 包成插件挂到 configureServer / configurePreviewServer；
 *   - Electron 侧：electron/main.mjs 把 handler 挂到自建 http 服务器。
 *
 * 全部只读 / 本机控制语义与原实现完全一致。
 */
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import nodePath from 'node:path'
import { fileURLToPath } from 'node:url'

const PROJECT_ROOT = nodePath.dirname(nodePath.dirname(fileURLToPath(import.meta.url)))

export function macroScriptPath(root = PROJECT_ROOT) {
  return nodePath.join(root, 'tools', 'win-macro.ps1')
}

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

function parseLastJson(text) {
  const lines = String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
  for (let i = lines.length - 1; i >= 0; i--) {
    try { return JSON.parse(lines[i]) } catch {}
  }
  return null
}

function runMacro(macroScript, args) {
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

/**
 * 外部自动翻页宏桥接：在本地 Windows 上枚举窗口、聚焦目标窗口（Word/WPS 等）并发送鼠标滚轮。
 * 计时循环在 Node 侧托管 PowerShell 子进程执行，浏览器切到后台或被最小化也不受节流影响。
 */
export function makeAutoPagerHandler({ macroScript = macroScriptPath() } = {}) {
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
    wheelLines: 3,
    error: '',
  }
  let child = null
  let childBuf = ''
  let stopping = false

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
      if (Number(msg.wheelLines) > 0) macro.wheelLines = Number(msg.wheelLines)
      macro.error = ''
    } else if (msg.event === 'target') {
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
        const { out, err } = await runMacro(macroScript, ['-Mode', 'list'])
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
        const { out, err } = await runMacro(macroScript, args)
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

  handler.stop = stopMacro
  return handler
}

/**
 * 本地 AI 接口转发中间件：解决部分大模型服务商不允许浏览器跨域(CORS)直连的问题。
 * 前端优先直连服务商；若被浏览器 CORS 拦截，自动回退到同源 /__ai_relay 转发，并实时透传 SSE 流。
 */
export function makeAiRelayHandler() {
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
  return handler
}

/* ---------- 真随机噪声桥（/__random/noise） ----------
   浏览器端只能拿到系统 CSPRNG（crypto.getRandomValues）；这里由本机服务端去拉外部物理噪声源
   （random.org 大气噪声、csprng.xyz 远程熵、ANU 量子随机），汇总成字节后同源返回。
   前端把外部噪声与系统 CSPRNG 异或混合，任一来源不可靠都不降低随机性。
   仅转发随机数、不涉及任何用户数据；20 秒内存缓存避免频繁请求外部站点。 */
const NOISE_SOURCES = [
  {
    id: 'random-org',
    name: '大气噪声',
    async fetchBytes(want) {
      const url = `https://www.random.org/integers/?num=${want}&min=0&max=255&col=1&base=10&format=plain&rnd=new`
      const res = await fetch(url, { signal: AbortSignal.timeout(4500), headers: { 'User-Agent': 'aitab-random-noise' } })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const nums = (await res.text()).trim().split(/\s+/).map((s) => Number(s))
      const bytes = nums.filter((n) => Number.isInteger(n) && n >= 0 && n <= 255)
      if (bytes.length < Math.min(want, 8)) throw new Error('bad payload')
      return Buffer.from(bytes)
    },
  },
  {
    id: 'csprng-xyz',
    name: '远程熵池',
    async fetchBytes() {
      const res = await fetch('https://csprng.xyz/v1/api', { signal: AbortSignal.timeout(4000), headers: { 'User-Agent': 'aitab-random-noise' } })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const j = await res.json()
      const bytes = Buffer.from(String(j?.Data || ''), 'base64')
      if (bytes.length < 16) throw new Error('bad payload')
      return bytes
    },
  },
  {
    id: 'anu-qrng',
    name: '量子噪声',
    async fetchBytes(want) {
      const url = `https://qrng.anu.edu.au/API/jsonI.php?length=${Math.min(want, 128)}&type=uint8`
      const res = await fetch(url, { signal: AbortSignal.timeout(2500), headers: { 'User-Agent': 'aitab-random-noise' } })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const j = await res.json()
      const bytes = (Array.isArray(j?.data) ? j.data : []).map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 255)
      if (bytes.length < Math.min(want, 8)) throw new Error('bad payload')
      return Buffer.from(bytes)
    },
  },
]

export function makeRandomNoiseHandler() {
  const CACHE_MS = 20000
  let cache = { at: 0, bytes: null, sources: [] }
  let inflight = null

  async function collect(want) {
    const results = await Promise.allSettled(NOISE_SOURCES.map((s) => s.fetchBytes(want)))
    const chunks = []
    const sources = []
    results.forEach((r, i) => {
      if (r.status === 'fulfilled' && r.value?.length) {
        chunks.push(r.value)
        sources.push({ id: NOISE_SOURCES[i].id, name: NOISE_SOURCES[i].name, bytes: r.value.length })
      }
    })
    if (!chunks.length) return { bytes: Buffer.alloc(0), sources: [] }
    return { bytes: Buffer.concat(chunks), sources }
  }

  return async function randomNoiseHandler(req, res, next) {
    if (!req.url || !req.url.startsWith('/__random/')) return next()
    let url
    try { url = new URL(req.url, 'http://127.0.0.1') } catch { return sendJson(res, 400, { ok: false, error: 'bad request' }) }
    if (url.pathname !== '/__random/noise') return sendJson(res, 404, { ok: false, error: 'not found' })
    if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'method not allowed' })
    const want = Math.max(16, Math.min(256, Math.round(Number(url.searchParams.get('bytes')) || 96)))
    try {
      const now = Date.now()
      if (!cache.bytes || now - cache.at > CACHE_MS) {
        if (!inflight) {
          inflight = collect(want)
            .then((r) => {
              if (r.bytes.length) cache = { at: Date.now(), bytes: r.bytes, sources: r.sources }
              return r
            })
            .finally(() => { inflight = null })
        }
        const r = await inflight
        if (!r.bytes.length) return sendJson(res, 200, { ok: false, error: '所有外部随机源暂不可用', sources: [] })
      }
      const slice = cache.bytes.subarray(0, Math.min(want, cache.bytes.length))
      sendJson(res, 200, {
        ok: true,
        bytes: slice.toString('base64'),
        bits: slice.length * 8,
        sources: cache.sources,
        ts: cache.at,
      })
    } catch (err) {
      sendJson(res, 200, { ok: false, error: String(err?.message || err), sources: [] })
    }
  }
}

/**
 * 小黑桌宠联动桥：aitab 息屏模式与「点桌宠唤回工具箱」的信号中转。
 * 小黑桌宠（独立软件）补丁渲染端轮询 /state，工具箱「息屏」时 POST /arm，
 * 桌宠保持可见，点桌宠后 POST /wake，前端轮询 /state 发现 wakeTs > armedTs 即恢复界面。
 * POST /__petwake/raise：点桌宠唤回工具箱——全屏应用（如 WPS 演示）盖住工具箱时，
 * 桌宠仍在桌面上，点它即按「标题包含」把工具箱所在窗口拉回前台。
 * onRaise（可选，Electron 用）：先让主进程把隐藏/最小化的窗口 show 出来，再由 win-macro 拉前台。
 */
export function makePetWakeHandler({ macroScript = macroScriptPath(), matchTitle = '班级 AI 工具箱', onRaise = null } = {}) {
  const state = { armed: false, armedTs: 0, wakeTs: 0, raisedAt: 0, lastRaise: null }
  let raising = null

  function raiseWindow(title) {
    if (raising) return raising
    raising = new Promise((resolve) => {
      const c = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', macroScript, '-Mode', 'raise', '-MatchTitle', String(title || matchTitle)],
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
      let pre = null
      if (typeof onRaise === 'function') {
        try { pre = await onRaise() } catch (e) { pre = { ok: false, error: String(e?.message || e) } }
      }
      let result = await raiseWindow(matchTitle)
      if ((!result || !result.ok) && pre && pre.ok) result = pre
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
  return handler
}

/**
 * 本地磁盘只读桥：文件管理页「此电脑」模式的文件系统后端。
 * - GET /__fsbridge/drives   枚举本地磁盘 / U 盘 / 网络磁盘（PowerShell CIM，15s 缓存；失败时退回逐盘符探测）
 * - GET /__fsbridge/ls?path= 列目录（含大小 / 修改时间，目录在前、按中文名排序）
 * - GET /__fsbridge/desktop  索引本机桌面（自动识别 OneDrive 重定向 / 中文「桌面」，过滤系统文件，目录在前并带项目数）
 * - GET /__fsbridge/raw?path= 流式返回文件内容（支持 HTTP Range，供视频拖动 / 下载 / 新窗口打开）
 * 全部只读，不提供任何写入 / 删除端点。
 */
export function makeFsBridgeHandler() {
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

  let desktopCache = { ts: 0, path: '' }
  const DESKTOP_SKIP = /^(desktop\.ini|thumbs\.db|\.ds_store)$/i

  // 解析当前用户桌面目录：优先常见路径（含 OneDrive 重定向与中文「桌面」），找不到再问 PowerShell GetFolderPath
  async function resolveDesktopPath() {
    if (desktopCache.ts && Date.now() - desktopCache.ts < 60000) return desktopCache.path
    const home = os.homedir()
    const cands = []
    for (const env of [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial]) {
      if (env) cands.push(nodePath.join(env, 'Desktop'), nodePath.join(env, '桌面'))
    }
    if (process.platform === 'win32') {
      cands.push(nodePath.join(home, 'Desktop'), nodePath.join(home, '桌面'))
    } else {
      cands.push(nodePath.join(home, 'Desktop'))
    }
    let found = ''
    for (const c of cands) {
      try {
        const st = await fsp.stat(c)
        if (st.isDirectory()) { found = c; break }
      } catch {}
    }
    if (!found) {
      found = await new Promise((resolve) => {
        try {
          const c = spawn(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command',
              '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; [Environment]::GetFolderPath("Desktop")'],
            { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
          )
          let out = ''
          c.stdout.on('data', (d) => (out += d.toString('utf8')))
          c.on('error', () => resolve(''))
          c.on('close', () => resolve(out.trim()))
          setTimeout(() => { try { c.kill() } catch {}; resolve('') }, 5000)
        } catch {
          resolve('')
        }
      })
      if (found) {
        try {
          const st = await fsp.stat(found)
          if (!st.isDirectory()) found = ''
        } catch {
          found = ''
        }
      }
    }
    desktopCache = { ts: Date.now(), path: found || '' }
    return desktopCache.path
  }

  async function listDesktop() {
    const p = await resolveDesktopPath()
    if (!p) return { ok: true, path: '', entries: [], missing: true }
    const dirents = await fsp.readdir(p, { withFileTypes: true })
    const entries = []
    for (const d of dirents) {
      if (DESKTOP_SKIP.test(d.name)) continue
      const full = nodePath.join(p, d.name)
      let size = 0
      let mtimeMs = 0
      try {
        const s = await fsp.stat(full)
        size = s.size
        mtimeMs = s.mtimeMs
      } catch {}
      const entry = { name: d.name, path: full, isDir: d.isDirectory(), size, mtimeMs }
      if (entry.isDir) {
        try {
          entry.count = (await fsp.readdir(full)).filter((n) => !DESKTOP_SKIP.test(n)).length
        } catch {
          entry.count = 0
        }
      }
      entries.push(entry)
    }
    entries.sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name, 'zh-CN')))
    return { ok: true, path: p, entries }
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
      if (pathname === '/__fsbridge/desktop' && req.method === 'GET') {
        const data = await listDesktop()
        sendJson(res, 200, data)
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
  return handler
}

/**
 * 解析 .env.local 文本（KEY=VALUE，忽略注释与空行）。
 * 供 Electron 版读取外置凭据文件使用；密钥不进入构建产物，只在运行时从本机文件读取。
 */
export function parseEnvLocal(text) {
  const out = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const eq = t.indexOf('=')
    if (eq <= 0) continue
    const key = t.slice(0, eq).trim()
    const val = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
    if (key) out[key] = val
  }
  return out
}
