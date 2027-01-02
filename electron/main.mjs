/**
 * 班级 AI 工具箱 · Electron 主进程
 *
 * 与开发版（vite dev）对齐的完整本地能力：
 * - 内置 http 服务器伺服 dist/ 静态产物（npm run build 的输出）
 * - 挂载与 vite.config.js 相同的共享桥接（server/bridges.mjs）：
 *     /__ai_relay    AI 跨域中继（SSE 透传 + Ed25519 签名回退）
 *     /__autopager/* 外部窗口自动翻页滚轮宏
 *     /__petwake/*   小黑悬浮球唤醒桥（含 raise 拉回前台）
 *     /__fsbridge/*  此电脑模式只读磁盘桥
 *     /__websearch   在线搜索桥（必应 RSS 检索，供 AI 助手「在线搜索」选项使用）
 *     /__dev_credentials  和风天气凭据注入（运行时读本机 .env.local，不进构建产物）
 * - 窗口标题固定「班级 AI 工具箱」（与 tools/win-macro.ps1 的 raise 匹配标题一致）
 */
import electron from 'electron'
const { app, BrowserWindow, Menu, shell, session, dialog, ipcMain, screen, desktopCapturer } = electron
import http from 'node:http'
import { spawn, execFile, execFileSync } from 'node:child_process'
import net from 'node:net'
import os from 'node:os'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import nodePath from 'node:path'
import {
  makeAiRelayHandler,
  makeAutoPagerHandler,
  makePetWakeHandler,
  makeFsBridgeHandler,
  makeRandomNoiseHandler,
  makeWebSearchHandler,
  makeFontHandler,
  macroScriptPath,
  parseEnvLocal,
} from '../server/bridges.mjs'
import { createPetHost } from './petHost.mjs'
import { pickArea, centerInArea, rightCenterInArea, abovePet } from './overlayLayout.mjs'

const WINDOW_TITLE = '班级 AI 工具箱'
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWin = null
let server = null
let autopagerHandler = null
let petHost = null
let serverPort = 0
let petWakeHandler = null

/** 汇总运行时凭据：优先环境变量，其次 exe 同目录 / 安装资源目录 / 用户数据目录下的 .env.local */
async function loadRuntimeCredentials() {
  const cred = {
    QWEATHER_API_HOST: process.env.QWEATHER_API_HOST || '',
    QWEATHER_API_KEY: process.env.QWEATHER_API_KEY || '',
  }
  const candidates = []
  try { candidates.push(nodePath.join(nodePath.dirname(app.getPath('exe')), '.env.local')) } catch {}
  try { candidates.push(nodePath.join(app.getAppPath(), '.env.local')) } catch {}
  try { candidates.push(nodePath.join(app.getPath('userData'), '.env.local')) } catch {}
  for (const file of candidates) {
    try {
      const parsed = parseEnvLocal(await fsp.readFile(file, 'utf8'))
      cred.QWEATHER_API_HOST = cred.QWEATHER_API_HOST || parsed.QWEATHER_API_HOST || ''
      cred.QWEATHER_API_KEY = cred.QWEATHER_API_KEY || parsed.QWEATHER_API_KEY || ''
      break
    } catch {}
  }
  return cred
}

function credentialsHandler(cred) {
  return (req, res, next) => {
    if (!req.url || !req.url.startsWith('/__dev_credentials')) return next()
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify({
      weather: { apiHost: cred.QWEATHER_API_HOST || '', apiKey: cred.QWEATHER_API_KEY || '' },
    }))
  }
}

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

/** 伺服 dist/ 静态产物；未知路径回退 index.html（SPA） */
function makeStaticHandler(distDir) {
  return async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    let pathname
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    } catch {
      pathname = '/'
    }
    if (pathname.includes('..')) pathname = '/'
    let file = nodePath.join(distDir, pathname === '/' ? 'index.html' : pathname)
    try {
      const st = await fsp.stat(file)
      if (st.isDirectory()) file = nodePath.join(file, 'index.html')
    } catch {
      file = nodePath.join(distDir, 'index.html')
    }
    try {
      const data = await fsp.readFile(file)
      res.statusCode = 200
      res.setHeader('Content-Type', STATIC_MIME[nodePath.extname(file).toLowerCase()] || 'application/octet-stream')
      res.setHeader('Cache-Control', 'no-cache')
      res.end(req.method === 'HEAD' ? undefined : data)
    } catch {
      res.statusCode = 404
      res.end('Not Found')
    }
  }
}

function findFreePort(start) {
  return new Promise((resolve, reject) => {
    const tryPort = (port) => {
      const s = net.createServer()
      s.once('error', () => (port < start + 20 ? tryPort(port + 1) : reject(new Error('no free port'))))
      s.once('listening', () => s.close(() => resolve(port)))
      s.listen(port, '127.0.0.1')
    }
    tryPort(start)
  })
}

async function startServer(distDir, cred) {
  const port = await findFreePort(5199)
  serverPort = port
  autopagerHandler = makeAutoPagerHandler({ macroScript: macroScriptPath(app.getAppPath()) })
  petWakeHandler = makePetWakeHandler({
    macroScript: macroScriptPath(app.getAppPath()),
    petHost: initPetHost(),
    // 点桌宠唤回：窗口若被 × 隐藏或最小化，先 show 出来，再由 win-macro 拉前台
    onRaise: async () => {
      if (!mainWin || mainWin.isDestroyed()) return { ok: false, error: 'window-not-found' }
      const wasVisible = mainWin.isVisible()
      if (mainWin.isMinimized()) mainWin.restore()
      if (!wasVisible) mainWin.show()
      return { ok: true, pre: wasVisible ? 'visible' : 'shown', title: WINDOW_TITLE, proc: '班级AI工具箱' }
    },
  })
  const handlers = [
    makeAiRelayHandler(),
    autopagerHandler,
    petWakeHandler,
    makeFsBridgeHandler(),
    makeRandomNoiseHandler(),
    makeWebSearchHandler(),
    // 桌宠菜单字体（小黑 file:// 页面跨源加载主界面同款字体）
    makeFontHandler({
      roots: [
        nodePath.join(distDir, 'assets'),
        nodePath.join(app.getAppPath(), 'src', 'assets', 'fonts'),
      ],
    }),
    credentialsHandler(cred),
    makeStaticHandler(distDir),
  ]
  server = http.createServer((req, res) => {
    for (const h of handlers) {
      let handled = false
      h(req, res, () => { handled = true })
      if (!handled) break
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  return port
}

/* ---------- 悬浮窗位置记忆与拖动 ----------
   位置存 userData/window-state.json（{x,y}）。校验 / 夹取策略：
   窗口顶边不越过所在显示器工作区顶边（保证顶栏拖拽区始终可抓），
   水平方向至少保留 MIN_VISIBLE_W 像素在某个显示器工作区内（避免拖出屏幕找不回来）。 */
const MIN_VISIBLE_W = 160
const MIN_VISIBLE_H = 60
let windowStateFile = ''
function getWindowStateFile() {
  if (!windowStateFile) {
    try { windowStateFile = nodePath.join(app.getPath('userData'), 'window-state.json') } catch { windowStateFile = '' }
  }
  return windowStateFile
}

function readSavedWindowPos() {
  try {
    const raw = JSON.parse(fs.readFileSync(getWindowStateFile(), 'utf8'))
    const x = Number(raw?.x)
    const y = Number(raw?.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    return { x: Math.round(x), y: Math.round(y) }
  } catch {
    return null
  }
}

function saveWindowPos(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return
  const file = getWindowStateFile()
  if (!file) return
  try {
    fs.mkdirSync(nodePath.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify({ x: Math.round(x), y: Math.round(y) }))
  } catch {}
}

/** 矩形 (x, y, W, H) 是否落在某个显示器工作区内且顶栏 / 面板有一部分可见 */
function isRectReachable(x, y, W, H) {
  try {
    return screen.getAllDisplays().some(({ workArea: wa }) => {
      const ix = Math.min(x + W, wa.x + wa.width) - Math.max(x, wa.x)
      return ix >= MIN_VISIBLE_W && y >= wa.y && y <= wa.y + wa.height - MIN_VISIBLE_H
    })
  } catch {
    return false
  }
}

/** 把候选窗口位置夹到「至少一部分可见」的范围内：取重叠最大的显示器工作区 */
function clampWindowPos(x, y) {
  let displays = []
  try { displays = screen.getAllDisplays() } catch {}
  if (!displays.length) return { x: Math.round(x), y: Math.round(y) }
  let W = 640
  let H = 853
  try {
    if (mainWin && !mainWin.isDestroyed()) {
      const b = mainWin.getBounds()
      W = b.width
      H = b.height
    }
  } catch {}
  let best = null
  let bestScore = -Infinity
  for (const d of displays) {
    const wa = d.workArea
    const ix = Math.max(0, Math.min(x + W, wa.x + wa.width) - Math.max(x, wa.x))
    const iy = Math.max(0, Math.min(y + H, wa.y + wa.height) - Math.max(y, wa.y))
    let score = ix * iy
    if (score === 0) {
      // 完全不重叠时选中心最近的显示器
      const dx = x + W / 2 - (wa.x + wa.width / 2)
      const dy = y + H / 2 - (wa.y + wa.height / 2)
      score = -(dx * dx + dy * dy)
    }
    if (score > bestScore) { bestScore = score; best = wa }
  }
  const wa = best
  const minX = wa.x - W + MIN_VISIBLE_W
  const maxX = wa.x + wa.width - MIN_VISIBLE_W
  const minY = wa.y
  const maxY = wa.y + wa.height - MIN_VISIBLE_H
  return {
    x: Math.round(Math.min(Math.max(x, minX), Math.max(minX, maxX))),
    y: Math.round(Math.min(Math.max(y, minY), Math.max(minY, maxY))),
  }
}

function floatWindowRect() {
  const { workArea } = screen.getPrimaryDisplay()
  // 与渲染端 calcFit 的 FIT_MARGIN=40 对齐：窗口 = 面板尺寸 + 40×2（四周留透明悬浮边距）
  const s = Math.max(0.7, Math.min((workArea.width - 120) / 640, (workArea.height - 120) / 853, 1.3))
  const W = Math.round(640 * s) + 40
  const H = Math.round(853 * s) + 40
  return {
    width: W,
    height: H,
    x: workArea.x + workArea.width - W - 24,
    y: workArea.y + Math.round((workArea.height - H) / 2),
  }
}

/* ---------- Our Free Model（本机 AI 网关）联动 ----------
   工具箱桌面版启动（含 Windows 开机自启）时，若 Our Free Model 未运行则「最小化、静默、不抢焦点」地打开它；
   服务由 OFM 自己的桌面壳管理，工具箱绝不单独启动它的内置服务（否则壳会弹 DATA_DIRECTORY_IN_USE 错误窗）。
   工具箱退出时不结束它（它是独立的 API 服务，可能还被别处使用）。
   定位 exe：环境变量 AITAB_OFM_EXE → 注册表卸载项（DisplayIcon / InstallLocation）→ 常见安装目录；
   运行检测：~/.our-free-model/service.lock 的 pid 存活，或 http://127.0.0.1:<standalonePort>/health 返回 ok。
   环境变量 AITAB_OFM=0 可关闭自动拉起（与 AITAB_PET=0 一致）。 */
const OFM_DEFAULT_PORT = 18900
const ofmState = { launching: false, lastError: '' }
let ofmExeCache
let ofmLaunchPromise = null

function ofmDataDir() {
  try { return nodePath.join(os.homedir(), '.our-free-model') } catch { return '' }
}

function readOfmPort() {
  try {
    const j = JSON.parse(fs.readFileSync(nodePath.join(ofmDataDir(), 'settings.json'), 'utf8'))
    const p = Number(j?.standalonePort)
    if (Number.isInteger(p) && p > 0 && p < 65536) return p
  } catch {}
  return OFM_DEFAULT_PORT
}

function readOfmLockPid() {
  try {
    const j = JSON.parse(fs.readFileSync(nodePath.join(ofmDataDir(), 'service.lock'), 'utf8'))
    const pid = Number(j?.pid)
    return Number.isInteger(pid) && pid > 0 ? pid : 0
  } catch {
    return 0
  }
}

function isPidAlive(pid) {
  if (!pid) return false
  try { process.kill(pid, 0); return true } catch (err) { return err?.code === 'EPERM' }
}

function findOfmExe() {
  if (ofmExeCache !== undefined) return ofmExeCache
  const cands = []
  if (process.env.AITAB_OFM_EXE) cands.push(process.env.AITAB_OFM_EXE)
  // 本机记住的路径（首次由注册表解析后写入 userData/ofm.json）
  try {
    const saved = JSON.parse(fs.readFileSync(nodePath.join(app.getPath('userData'), 'ofm.json'), 'utf8'))
    if (saved?.exe) cands.push(String(saved.exe))
  } catch {}
  // 注册表卸载项：DisplayIcon / InstallLocation 指向 ofm-desktop.exe（PowerShell 查询，隐藏窗口）
  if (process.platform === 'win32') {
    try {
      const ps = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; " +
        "$p=@('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'); " +
        "Get-ItemProperty $p -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like '*Our Free Model*' } | ForEach-Object { if ($_.DisplayIcon) { $_.DisplayIcon } elseif ($_.InstallLocation) { Join-Path $_.InstallLocation 'ofm-desktop.exe' } } | Select-Object -First 1"
      const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 8000 })
      const line = String(out || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((s) => s.trim()).find(Boolean)
      if (line) cands.push(line.replace(/^"|"$/g, '').replace(/,\d+$/, ''))
    } catch {}
  }
  const pf = process.env.ProgramFiles || 'C:\\Program Files'
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  const local = process.env.LOCALAPPDATA || ''
  cands.push(
    nodePath.join(pf, 'Our Free Model', 'ofm-desktop.exe'),
    nodePath.join(pf86, 'Our Free Model', 'ofm-desktop.exe'),
    local ? nodePath.join(local, 'Programs', 'Our Free Model', 'ofm-desktop.exe') : '',
    'E:\\Ai\\our free model\\ofm-desktop.exe',
  )
  for (const c of cands) {
    try {
      if (c && fs.existsSync(c) && fs.statSync(c).isFile()) {
        ofmExeCache = c
        try {
          fs.mkdirSync(app.getPath('userData'), { recursive: true })
          fs.writeFileSync(nodePath.join(app.getPath('userData'), 'ofm.json'), JSON.stringify({ exe: c }))
        } catch {}
        return c
      }
    } catch {}
  }
  ofmExeCache = ''
  return ''
}

function checkOfmHealth(port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    let done = false
    const finish = (v) => { if (!done) { done = true; resolve(v) } }
    try {
      const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: timeoutMs }, (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (c) => { if (raw.length < 4096) raw += c })
        res.on('end', () => {
          try {
            const j = JSON.parse(raw)
            finish({ ok: res.statusCode === 200 && j?.ok === true, version: String(j?.version || '') })
          } catch { finish({ ok: false, version: '' }) }
        })
      })
      req.on('timeout', () => { req.destroy(); finish({ ok: false, version: '' }) })
      req.on('error', () => finish({ ok: false, version: '' }))
    } catch { finish({ ok: false, version: '' }) }
  })
}

async function getOfmStatus() {
  const exe = findOfmExe()
  const port = readOfmPort()
  const procAlive = isPidAlive(readOfmLockPid())
  const health = await checkOfmHealth(port)
  return {
    ok: true,
    installed: Boolean(exe),
    exe,
    port,
    running: Boolean(procAlive || health.ok),
    ready: health.ok,
    version: health.version || '',
    launching: ofmState.launching,
    error: ofmState.lastError || '',
    autoStart: process.env.AITAB_OFM !== '0',
  }
}

/** 隐藏窗口运行一段 PowerShell 脚本（不弹黑窗），失败静默返回空串 */
function runPowerShellHidden(script, timeoutMs = 8000) {
  return new Promise((resolve) => {
    try {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: timeoutMs, env: ofmCleanEnv() }, (err, stdout) => {
        resolve(err ? '' : String(stdout || ''))
      })
    } catch { resolve('') }
  })
}

/** 去掉开发/沙箱环境里会干扰内置 Node 运行时的变量（NODE_OPTIONS 等） */
function ofmCleanEnv() {
  const env = { ...process.env }
  delete env.NODE_OPTIONS
  delete env.NODE_PATH
  delete env.ELECTRON_RUN_AS_NODE
  delete env.NODE_EXTRA_CA_CERTS
  return env
}

const psQuote = (s) => "'" + String(s).replace(/'/g, "''") + "'"

function spawnOfmDirect(exe) {
  try {
    const child = spawn(exe, [], { cwd: nodePath.dirname(exe), env: ofmCleanEnv(), detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', (err) => { ofmState.lastError = String(err?.message || err) })
    child.unref()
  } catch (err) {
    ofmState.lastError = String(err?.message || err)
  }
}

/** 以「最小化」方式拉起 Our Free Model 桌面壳：STARTUPINFO 最小化（SW_SHOWMINIMIZED）+ 隐藏 PowerShell 宿主 */
function launchOfmMinimized(exe) {
  const ps = `Start-Process -FilePath ${psQuote(exe)} -WorkingDirectory ${psQuote(nodePath.dirname(exe))} -WindowStyle Minimized`
  try {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { env: ofmCleanEnv(), detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', () => spawnOfmDirect(exe))
    child.unref()
  } catch {
    spawnOfmDirect(exe)
  }
}

/**
 * 持续压制 Our Free Model 主窗口（黑框修复，2027-01-02）：
 * 桌面壳启动后、内置服务就绪前，主窗口会以未绘制的纯黑状态在桌面停留数秒（Tauri/WebView2 首帧前就是黑底，
 * 用户实测截图「启动会有黑框框」）。这里不等 /health，窗口一出现就 ShowWindowAsync(7)（SW_SHOWMINNOACTIVE，
 * 最小化且不抢焦点），单条隐藏 PowerShell 进程内循环 watchSeconds 秒，保证整个启动过程窗口不露面；
 * 之后用户自己点开时 WebView2 已完成首帧，能正常显示界面。
 */
function minimizeOfmWatch(watchSeconds = 15) {
  if (process.platform !== 'win32') return
  const ps = [
    "Add-Type 'using System; using System.Runtime.InteropServices; public static class OfmWatch { [DllImport(\"user32.dll\")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); }';",
    `$end = (Get-Date).AddSeconds(${Math.max(1, Math.round(watchSeconds))})`,
    'while ((Get-Date) -lt $end) {',
    '  $w = Get-Process -Name ofm-desktop -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1;',
    '  if ($w) { [void][OfmWatch]::ShowWindowAsync($w.MainWindowHandle, 7) }',
    '  Start-Sleep -Milliseconds 400',
    '}',
  ].join(' ')
  runPowerShellHidden(ps, (watchSeconds + 5) * 1000).catch(() => {})
}

/** 把 Our Free Model 主窗口强制最小化（SW_SHOWMINNOACTIVE=7，最小化但不激活、不抢焦点） */
async function minimizeOfmWindow() {
  if (process.platform !== 'win32') return
  const ps = [
    "Add-Type 'using System; using System.Runtime.InteropServices; public static class OfmWin { [DllImport(\"user32.dll\")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); }';",
    '$w = Get-Process -Name ofm-desktop -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1;',
    'if ($w) { [void][OfmWin]::ShowWindowAsync($w.MainWindowHandle, 7) }',
  ].join(' ')
  await runPowerShellHidden(ps, 8000)
}

/**
 * 未运行则以「最小化、静默、不抢焦点」方式打开 Our Free Model 桌面壳，并等待 /health 就绪（最长 waitMs）。
 * 只负责打开并最小化窗口：内置服务完全交给 OFM 自己的桌面壳管理，
 * 工具箱绝不能抢先单独启动它的内置服务——否则壳会因数据目录锁被占而弹「DATA_DIRECTORY_IN_USE」错误窗。
 */
async function ensureOfmRunning({ waitMs = 30000 } = {}) {
  if (process.env.AITAB_OFM === '0') return { ...(await getOfmStatus()), skipped: true }
  if (ofmLaunchPromise) return ofmLaunchPromise
  ofmLaunchPromise = (async () => {
    const before = await getOfmStatus()
    if (before.ready || before.running) return before
    if (!before.installed) {
      ofmState.lastError = '未找到 Our Free Model'
      return before
    }
    ofmState.launching = true
    ofmState.lastError = ''
    launchOfmMinimized(before.exe)
    // 黑框修复：不等 /health，窗口一出现就持续最小化，避免首帧前的黑窗口露在桌面上
    minimizeOfmWatch(15)
    let status = await getOfmStatus()
    const deadline = Date.now() + waitMs
    while (!status.ready && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 600))
      status = await getOfmStatus()
    }
    ofmState.launching = false
    if (status.ready) {
      // 静默启动：把主窗口最小化（不激活、不抢焦点），1.5 秒后再补一次，防止窗口延迟显示
      await minimizeOfmWindow()
      setTimeout(() => { minimizeOfmWindow().catch(() => {}) }, 1500)
    } else if (!ofmState.lastError) {
      ofmState.lastError = '启动超时，请手动打开 Our Free Model'
    }
    return { ...(await getOfmStatus()), launched: true }
  })()
  try {
    return await ofmLaunchPromise
  } finally {
    ofmLaunchPromise = null
  }
}

/**
 * 集成桌宠（小黑桌宠）：由 petHost 统一托管进程生命周期、补丁自动同步与启停开关。
 * 查找顺序：AITAB_PET_EXE / AITAB_PET_DIR → resources/pet → exe 同目录 pet/ → 开发目录 pet/ → exe 同级 xiaohei-pet/。
 * 设置环境变量 AITAB_PET=0 可临时关闭自动启动。
 */
function initPetHost() {
  if (petHost) return petHost
  let exeDir = ''
  let userDataDir = ''
  try { exeDir = nodePath.dirname(app.getPath('exe')) } catch {}
  try { userDataDir = app.getPath('userData') } catch {}
  petHost = createPetHost({
    appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath || '',
    exeDir,
    userDataDir,
    env: process.env,
    onChange: () => {
      // 状态变化时推送渲染端（设置页桌宠卡片实时刷新）
      try { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('aitab-pet-changed') } catch {}
    },
  })
  return petHost
}

function createWindow(port) {
  const rect = floatWindowRect()
  // 位置记忆：上次保存的位置仍可用（顶栏可见）就沿用，否则回到默认贴右侧位置
  const saved = readSavedWindowPos()
  const pos = saved && isRectReachable(saved.x, saved.y, rect.width, rect.height) ? saved : { x: rect.x, y: rect.y }
  mainWin = new BrowserWindow({
    ...rect,
    x: pos.x,
    y: pos.y,
    // 桌面悬浮窗：无边框 + 透明背景，640×853 面板本体即悬浮窗，默认贴桌面右侧
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: true,
    title: WINDOW_TITLE,
    autoHideMenuBar: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: nodePath.join(app.getAppPath(), 'electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // 窗口隐藏 / 最小化时也要保持桌宠动作轮询（/__petwake/state）与息屏唤醒（/__petwake/state）即时响应，
      // 否则 Chromium 后台节流会把 600ms 轮询拖到约 1 分钟一次，桌宠菜单点了半天没反应
      backgroundThrottling: false,
    },
  })
  // 标题保持固定，供小黑悬浮球 raise 按标题找窗口
  mainWin.on('page-title-updated', (e) => e.preventDefault())
  mainWin.once('ready-to-show', () => mainWin.show())
  // 拖动结束 / 窗口移动后防抖写回位置；关闭前再落盘一次
  let moveSaveTimer = null
  const scheduleSaveWindowPos = () => {
    clearTimeout(moveSaveTimer)
    moveSaveTimer = setTimeout(() => {
      moveSaveTimer = null
      if (!mainWin || mainWin.isDestroyed()) return
      try {
        const [x, y] = mainWin.getPosition()
        saveWindowPos(x, y)
      } catch {}
    }, 250)
  }
  mainWin.on('moved', scheduleSaveWindowPos)
  mainWin.on('close', () => {
    clearTimeout(moveSaveTimer)
    moveSaveTimer = null
    if (!mainWin || mainWin.isDestroyed()) return
    try {
      const [x, y] = mainWin.getPosition()
      saveWindowPos(x, y)
    } catch {}
  })
  mainWin.on('closed', () => { mainWin = null })
  // 站外链接交给系统默认浏览器；拦截 window.open
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWin.loadURL(`http://127.0.0.1:${port}/`)
}

ipcMain.handle('aitab-close', () => {
  if (mainWin) mainWin.hide()
})

/* ---------- 桌宠菜单独立浮层（抽号居中 / 小黑头顶迷你计时 / 快速识别屏幕） ----------
   三个浮层共用同一份渲染端产物（?overlay=rollcall|timer|screen），透明无边框、置顶、不进任务栏：
   - rollcall：屏幕正中，鼠标穿透 + 不抢焦点，展示 5 秒自动隐藏（不打开主窗口）；
   - timer：贴在小黑头顶，按桌宠渲染端上报的窗口矩形（petRect）定位，并随桌宠移动跟随；
   - screen：屏幕右侧居中，可交互（截屏 + 模型选择 + AI 识别，会话写入 AI 历史记录）。 */
const OVERLAY_SPECS = {
  rollcall: { width: 640, height: 420, focusable: false, clickThrough: true },
  timer: { width: 280, height: 136, focusable: true, clickThrough: false },
  screen: { width: 420, height: 620, focusable: true, clickThrough: false },
}
const overlayWins = new Map()
let rollFlashHideTimer = null
let timerFollowTimer = null

function workAreaAtCursor() {
  try {
    const pt = screen.getCursorScreenPoint()
    return pickArea(screen.getAllDisplays().map((d) => d.workArea), pt)
  } catch {
    return { x: 0, y: 0, width: 1920, height: 1080 }
  }
}

function createOverlayWindow(name) {
  const spec = OVERLAY_SPECS[name]
  if (!spec) return null
  const win = new BrowserWindow({
    width: spec.width,
    height: spec.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: spec.focusable,
    show: false,
    // 标题避开「班级 AI 工具箱」匹配串，防止 win-macro raise 误选浮层窗口
    title: 'aitab-overlay-' + name,
    autoHideMenuBar: true,
    webPreferences: {
      preload: nodePath.join(app.getAppPath(), 'electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  })
  try { win.setAlwaysOnTop(true, 'screen-saver') } catch {}
  if (spec.clickThrough) {
    try { win.setIgnoreMouseEvents(true) } catch {}
  }
  win.on('page-title-updated', (e) => e.preventDefault())
  win.on('closed', () => {
    if (overlayWins.get(name) === win) overlayWins.delete(name)
    if (name === 'timer') stopTimerFollow()
  })
  try { win.loadURL(`http://127.0.0.1:${serverPort}/?overlay=${encodeURIComponent(name)}`) } catch {}
  overlayWins.set(name, win)
  return win
}

function getOverlayWindow(name) {
  const old = overlayWins.get(name)
  if (old && !old.isDestroyed()) return old
  return createOverlayWindow(name)
}

function sendOverlayData(win, data) {
  if (!win || win.isDestroyed()) return
  win.__aitabOverlayData = data
  const push = () => {
    try { win.webContents.send('aitab-overlay-data', win.__aitabOverlayData) } catch {}
  }
  if (win.webContents.isLoading()) {
    if (!win.__aitabOverlayWired) {
      win.__aitabOverlayWired = true
      win.webContents.once('did-finish-load', () => {
        win.__aitabOverlayWired = false
        try { win.webContents.send('aitab-overlay-data', win.__aitabOverlayData) } catch {}
      })
    }
  } else {
    push()
  }
}

function currentPetRect() {
  try {
    return petWakeHandler && typeof petWakeHandler.getPetRect === 'function' ? petWakeHandler.getPetRect() : null
  } catch {
    return null
  }
}

function petWorkArea(petRect) {
  try {
    const areas = screen.getAllDisplays().map((d) => d.workArea)
    const center = petRect && petRect.w > 0 ? { x: petRect.x + petRect.w / 2, y: petRect.y + petRect.h / 2 } : null
    return pickArea(areas, center)
  } catch {
    return workAreaAtCursor()
  }
}

function placeTimerOverlay(win) {
  if (!win || win.isDestroyed()) return
  const spec = OVERLAY_SPECS.timer
  const pr = currentPetRect()
  const r = abovePet(petWorkArea(pr), pr, spec.width, spec.height)
  try {
    const b = win.getBounds()
    if (b.x !== r.x || b.y !== r.y || b.width !== r.width || b.height !== r.height) {
      win.setBounds({ x: r.x, y: r.y, width: r.width, height: r.height }, false)
    }
  } catch {}
}

function stopTimerFollow() {
  if (timerFollowTimer) {
    clearInterval(timerFollowTimer)
    timerFollowTimer = null
  }
}

function startTimerFollow(win) {
  stopTimerFollow()
  // 桌宠每 0.6s 上报一次贴图框，350ms 轮询跟随足够跟手
  timerFollowTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return
    placeTimerOverlay(win)
  }, 350)
}

ipcMain.handle('aitab-overlay-rollflash', (_e, payload) => {
  if (!payload || typeof payload !== 'object') return { ok: false, error: 'bad-payload' }
  const spec = OVERLAY_SPECS.rollcall
  const win = getOverlayWindow('rollcall')
  if (!win) return { ok: false, error: 'no-window' }
  const r = centerInArea(workAreaAtCursor(), spec.width, spec.height)
  try { win.setBounds({ x: r.x, y: r.y, width: r.width, height: r.height }, false) } catch {}
  sendOverlayData(win, { type: 'rollcall', flash: payload })
  try { win.showInactive() } catch {}
  clearTimeout(rollFlashHideTimer)
  rollFlashHideTimer = setTimeout(() => {
    try { if (!win.isDestroyed()) win.hide() } catch {}
  }, 5200)
  return { ok: true }
})

ipcMain.handle('aitab-overlay-open', async (_e, name) => {
  const key = String(name || '').trim().toLowerCase()
  if (key === 'timer') {
    const win = getOverlayWindow('timer')
    if (!win) return { ok: false, error: 'no-window' }
    // 桌宠每 0.6s 才上报一次贴图位置；刚启动/刚重启时可能还没收到，先等一小会儿再定位，
    // 避免浮层先落到右下角兜底位置再跳到小黑头顶
    if (!currentPetRect()) {
      for (let i = 0; i < 14 && !currentPetRect(); i++) {
        await new Promise((r) => setTimeout(r, 100))
      }
    }
    placeTimerOverlay(win)
    try { win.showInactive() } catch {}
    startTimerFollow(win)
    sendOverlayData(win, { type: 'open' })
    return { ok: true }
  }
  if (key === 'screen') {
    const spec = OVERLAY_SPECS.screen
    const win = getOverlayWindow('screen')
    if (!win) return { ok: false, error: 'no-window' }
    const r = rightCenterInArea(workAreaAtCursor(), spec.width, spec.height)
    try { win.setBounds({ x: r.x, y: r.y, width: r.width, height: r.height }, false) } catch {}
    // 先把浮层藏好再截屏，避免截图里出现「快速识别屏幕」面板自身；截图随 open 事件一起推送
    const shot = await captureScreenJpeg()
    try { win.show(); win.focus() } catch {}
    sendOverlayData(win, { type: 'open', shot: shot.ok ? shot : null, captureError: shot.ok ? '' : shot.error })
    return { ok: true, shot: shot.ok }
  }
  return { ok: false, error: 'unknown-overlay' }
})

ipcMain.handle('aitab-overlay-close', (_e, name) => {
  const key = String(name || '').trim().toLowerCase()
  if (key === 'timer') stopTimerFollow()
  const win = overlayWins.get(key)
  if (win && !win.isDestroyed()) {
    try { win.hide() } catch {}
  }
  return { ok: true }
})

/** 截取光标所在屏幕（JPEG dataURL）；截屏瞬间临时隐藏本应用的浮层窗口，避免把浮层自己截进去 */
async function captureScreenJpeg() {
  const hidden = []
  for (const w of overlayWins.values()) {
    if (!w || w.isDestroyed()) continue
    try {
      if (w.isVisible()) {
        hidden.push({ w, focused: w.isFocused() })
        w.hide()
      }
    } catch {}
  }
  if (hidden.length) await new Promise((r) => setTimeout(r, 140))
  try {
    const pt = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(pt)
    const maxDim = 1920
    const scale = Math.min(1, maxDim / Math.max(display.size.width, display.size.height))
    const tw = Math.max(64, Math.round(display.size.width * display.scaleFactor * scale))
    const th = Math.max(64, Math.round(display.size.height * display.scaleFactor * scale))
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: tw, height: th },
      fetchWindowIcons: false,
    })
    if (!sources || !sources.length) return { ok: false, error: '未找到可截取的屏幕' }
    const target = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0]
    const image = target.thumbnail
    if (!image || image.isEmpty()) return { ok: false, error: '屏幕截图为空' }
    const jpeg = image.toJPEG(90)
    return {
      ok: true,
      dataUrl: 'data:image/jpeg;base64,' + jpeg.toString('base64'),
      width: tw,
      height: th,
      display: display.label || '',
    }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) }
  } finally {
    for (const { w, focused } of hidden) {
      try {
        if (w.isDestroyed()) continue
        if (focused) {
          w.show()
          w.focus()
        } else {
          w.showInactive()
        }
      } catch {}
    }
  }
}

ipcMain.handle('aitab-capture-screen', () => captureScreenJpeg())

/** 从浮层跳回主界面指定页面（如「管理模型…」「去设置」） */
ipcMain.handle('aitab-open-main', (_e, view) => {
  if (!mainWin || mainWin.isDestroyed()) return { ok: false, error: 'window-not-found' }
  try {
    if (mainWin.isMinimized()) mainWin.restore()
    if (!mainWin.isVisible()) mainWin.show()
    mainWin.focus()
    if (typeof view === 'string' && view) mainWin.webContents.send('aitab-navigate', view)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) }
  }
})

/* ---------- 悬浮窗拖动：位置查询 / 移动（渲染端 pointer 事件驱动，setPosition 只移动不改尺寸） ---------- */
ipcMain.handle('aitab-window-get-position', () => {
  if (!mainWin || mainWin.isDestroyed()) return null
  try {
    const [x, y] = mainWin.getPosition()
    return { x, y }
  } catch {
    return null
  }
})

ipcMain.handle('aitab-window-set-position', (_e, x, y) => {
  if (!mainWin || mainWin.isDestroyed()) return null
  const nx = Number(x)
  const ny = Number(y)
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null
  const pos = clampWindowPos(nx, ny)
  try {
    // animate=false：Windows 上立即到位，拖动不拖泥带水
    mainWin.setPosition(pos.x, pos.y, false)
  } catch {}
  return pos
})

/* ---------- Our Free Model 联动：状态查询 / 手动拉起 ---------- */
ipcMain.handle('aitab-ofm-status', () => getOfmStatus())
ipcMain.handle('aitab-ofm-start', () => ensureOfmRunning())

/* ---------- 桌宠宿主控制（设置页桌宠卡片） ---------- */
ipcMain.handle('aitab-pet-status', () => {
  try { return { ok: true, pet: initPetHost().status() } } catch (err) { return { ok: false, pet: null, error: String(err?.message || err) } }
})

ipcMain.handle('aitab-pet-control', async (_e, op) => {
  const host = initPetHost()
  try {
    const action = String(op || '').trim().toLowerCase()
    if (action === 'start') host.start()
    else if (action === 'stop') host.stop()
    else if (action === 'restart') await host.restart()
    else if (action === 'enable') host.setEnabled(true)
    else if (action === 'disable') host.setEnabled(false)
    else if (action !== 'status') return { ok: false, error: 'unknown-op', pet: host.status() }
    return { ok: true, pet: host.status() }
  } catch (err) {
    return { ok: false, error: String(err?.message || err), pet: host.status() }
  }
})

/* ---------- 在线更新检查：GitHub Releases，仅提示不自动下载 ---------- */
function readAppPackage() {
  try {
    return JSON.parse(fs.readFileSync(nodePath.join(app.getAppPath(), 'package.json'), 'utf8'))
  } catch {
    return null
  }
}

function compareSemver(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0)
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0)
  }
  return 0
}

ipcMain.handle('aitab-app-info', () => ({ version: app.getVersion(), desktop: true }))

ipcMain.handle('aitab-check-update', async () => {
  const current = app.getVersion()
  const pub = readAppPackage()?.build?.publish
  if (!pub || pub.provider !== 'github' || !pub.owner || !pub.repo) {
    return { ok: false, reason: 'not-configured', current }
  }
  const releasesUrl = `https://github.com/${pub.owner}/${pub.repo}/releases`
  try {
    const res = await fetch(`https://api.github.com/repos/${pub.owner}/${pub.repo}/releases/latest`, {
      headers: { 'User-Agent': 'aitab-update-check', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(10000),
    })
    if (res.status === 404) return { ok: true, hasUpdate: false, current, latest: null, url: releasesUrl }
    if (!res.ok) throw new Error('GitHub API ' + res.status)
    const data = await res.json()
    const latest = String(data.tag_name || '').replace(/^v/i, '')
    const asset = (data.assets || []).find((a) => /setup.*\.exe$/i.test(a.name) || /便携版\.exe$/.test(a.name)) || null
    return {
      ok: true,
      hasUpdate: Boolean(latest) && compareSemver(latest, current) > 0,
      current,
      latest,
      name: data.name || '',
      url: asset?.browser_download_url || data.html_url || releasesUrl,
    }
  } catch (err) {
    return { ok: false, reason: 'network', message: String(err?.message || err), current }
  }
})

ipcMain.handle('aitab-open-external', (_e, url) => {
  if (typeof url === 'string' && /^https:\/\/(github\.com|api\.github\.com)\//i.test(url)) {
    shell.openExternal(url)
    return true
  }
  return false
})

/* ---------- 开机自启：Electron 登录项（Windows 写 HKCU Run 注册表键，无计划任务、无黑窗） ---------- */
ipcMain.handle('aitab-autostart-get', () => {
  try {
    return { ok: true, enabled: Boolean(app.getLoginItemSettings().openAtLogin) }
  } catch (err) {
    return { ok: false, enabled: false, message: String(err?.message || err) }
  }
})

ipcMain.handle('aitab-autostart-set', (_e, enabled) => {
  try {
    // path 不传即当前 exe（安装版 / 便携版各自注册自身路径）
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled), args: [] })
    return { ok: true, enabled: Boolean(app.getLoginItemSettings().openAtLogin) }
  } catch (err) {
    return { ok: false, message: String(err?.message || err) }
  }
})

app.on('second-instance', () => {
  if (mainWin) {
    if (mainWin.isMinimized()) mainWin.restore()
    mainWin.show()
    mainWin.focus()
    mainWin.webContents.send('aitab-reopened')
  }
})

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null)
  // 下载文件（如此电脑模式的「下载」）走系统保存对话框
  session.defaultSession.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ title: '保存文件' })
  })
  try {
    const distDir = nodePath.join(app.getAppPath(), 'dist')
    const cred = await loadRuntimeCredentials()
    const port = await startServer(distDir, cred)
    createWindow(port)
    initPetHost().start()
    // Our Free Model 联动：启动（含开机自启）时若未运行则拉起，不阻塞窗口显示
    ensureOfmRunning().catch(() => {})
  } catch (err) {
    dialog.showErrorBox('启动失败', String(err?.message || err))
    app.quit()
  }
})

app.on('window-all-closed', () => {
  app.quit()
})

app.on('before-quit', () => {
  if (petHost) petHost.dispose()
  if (autopagerHandler?.stop) autopagerHandler.stop()
  if (server) {
    try { server.close() } catch {}
    server = null
  }
})
