const { app, BrowserWindow, screen, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')

// 窗口位置记忆文件（存在用户数据目录，不会随程序更新丢失）
const POS_FILE = path.join(app.getPath('userData'), 'window-pos.json')

function loadPos() {
  try { return JSON.parse(fs.readFileSync(POS_FILE, 'utf8')) } catch (e) { return null }
}

function savePos(win) {
  try {
    const [x, y] = win.getPosition()
    fs.writeFileSync(POS_FILE, JSON.stringify({ x, y }))
  } catch (e) { /* 忽略 */ }
}

let mainWindow = null
let aboutWindow = null

function createWindow() {
  const pos = loadPos()

  mainWindow = new BrowserWindow({
    width: 370,
    height: 215,
    x: pos ? pos.x : undefined,
    y: pos ? pos.y : undefined,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: false,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  })

  mainWindow.loadFile('index.html')

  // 首次运行放到屏幕右上角
  if (!pos) {
    const { width } = screen.getPrimaryDisplay().workAreaSize
    mainWindow.setPosition(width - 390, 60)
  }

  // 窗口移动后记住位置
  mainWindow.on('moved', () => savePos(mainWindow))
}

/* ============================================================
 *  IPC：开机自启动
 * ============================================================ */
ipcMain.handle('get-autostart', () => {
  return app.getLoginItemSettings().openAtLogin
})

ipcMain.handle('set-autostart', (_event, enable) => {
  app.setLoginItemSettings({
    openAtLogin: enable,
    path: process.execPath
  })
  return app.getLoginItemSettings().openAtLogin
})

/* ============================================================
 *  IPC：退出程序
 * ============================================================ */
ipcMain.on('app-quit', () => {
  if (mainWindow) savePos(mainWindow)
  app.quit()
})

/* ============================================================
 *  IPC：打开关于窗口（独立弹窗）
 * ============================================================ */
ipcMain.handle('open-about', () => {
  if (aboutWindow && !aboutWindow.isDestroyed()) {
    aboutWindow.focus()
    return
  }

  aboutWindow = new BrowserWindow({
    width: 280,
    height: 330,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    parent: mainWindow,
    modal: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  aboutWindow.loadFile('about.html')

  aboutWindow.on('closed', () => {
    aboutWindow = null
  })
})

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
