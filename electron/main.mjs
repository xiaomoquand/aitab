/**
 * 班级 AI 工具箱 · Electron 主进程
 *
 * 与开发版（vite dev）对齐的完整本地能力：
 * - 内置 http 服务器伺服 dist/ 静态产物（npm run build 的输出）
 * - 挂载与 vite.config.js 相同的共享桥接（server/bridges.mjs）：
 *     /__ai_relay    AI 跨域中继（SSE 透传 + Ed25519 签名回退）
 *     /__autopager/* 外部窗口自动翻页滚轮宏
 *     /__petwake/*   小黑桌宠息屏唤醒桥（含 raise 拉回前台）
 *     /__fsbridge/*  此电脑模式只读磁盘桥
 *     /__dev_credentials  和风天气凭据注入（运行时读本机 .env.local，不进构建产物）
 * - 窗口标题固定「班级 AI 工具箱」（与 tools/win-macro.ps1 的 raise 匹配标题一致）
 */
import electron from 'electron'
const { app, BrowserWindow, Menu, shell, session, dialog, ipcMain, screen } = electron
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import nodePath from 'node:path'
import {
  makeAiRelayHandler,
  makeAutoPagerHandler,
  makePetWakeHandler,
  makeFsBridgeHandler,
  macroScriptPath,
  parseEnvLocal,
} from '../server/bridges.mjs'

const WINDOW_TITLE = '班级 AI 工具箱'
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWin = null
let server = null
let autopagerHandler = null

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
  autopagerHandler = makeAutoPagerHandler({ macroScript: macroScriptPath(app.getAppPath()) })
  const handlers = [
    makeAiRelayHandler(),
    autopagerHandler,
    makePetWakeHandler({ macroScript: macroScriptPath(app.getAppPath()) }),
    makeFsBridgeHandler(),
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

function createWindow(port) {
  const rect = floatWindowRect()
  mainWin = new BrowserWindow({
    ...rect,
    // 桌面悬浮窗：无边框 + 透明背景，640×853 面板本体即悬浮窗，贴桌面右侧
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
    },
  })
  // 标题保持固定，供小黑桌宠 raise 按标题找窗口
  mainWin.on('page-title-updated', (e) => e.preventDefault())
  mainWin.once('ready-to-show', () => mainWin.show())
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
  } catch (err) {
    dialog.showErrorBox('启动失败', String(err?.message || err))
    app.quit()
  }
})

app.on('window-all-closed', () => {
  app.quit()
})

app.on('before-quit', () => {
  if (autopagerHandler?.stop) autopagerHandler.stop()
  if (server) {
    try { server.close() } catch {}
    server = null
  }
})
