/**
 * 预加载桥：向渲染端暴露最小桌面能力（悬浮窗模式）。
 * 渲染端通过 window.aitab 检测是否运行在 Electron 桌面壳内。
 * 注意：Electron 沙箱 preload 只支持 CommonJS，必须是 .cjs。
 */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('aitab', {
  desktop: true,
  /** 确认关闭后调用：隐藏窗口（进程保留，双击桌面快捷方式可重新唤回） */
  closeWindow: () => ipcRenderer.invoke('aitab-close'),
  /** 窗口被重新唤回（second-instance）时回调 */
  onReopened: (cb) => ipcRenderer.on('aitab-reopened', () => cb()),
  /** 应用版本信息（package.json version） */
  getAppInfo: () => ipcRenderer.invoke('aitab-app-info'),
  /** 在线更新检查（GitHub Releases，仅提示不自动下载） */
  checkUpdate: () => ipcRenderer.invoke('aitab-check-update'),
  /** 打开下载页（仅放行 GitHub 域名） */
  openExternal: (url) => ipcRenderer.invoke('aitab-open-external', url),
  /** 开机自启状态查询（登录项） */
  getAutoStart: () => ipcRenderer.invoke('aitab-autostart-get'),
  /** 开机自启开关（登录项，Windows 写注册表 Run 键） */
  setAutoStart: (enabled) => ipcRenderer.invoke('aitab-autostart-set', enabled),
  /** 悬浮窗当前位置（拖动起点），返回 { x, y } 或 null */
  getWindowPosition: () => ipcRenderer.invoke('aitab-window-get-position'),
  /** 移动悬浮窗到屏幕坐标 (x, y)，主进程限制在工作区内 */
  moveWindow: (x, y) => ipcRenderer.invoke('aitab-window-set-position', x, y),
  /** Our Free Model 联动状态（是否安装 / 运行中 / 版本 / 端口） */
  getOfmStatus: () => ipcRenderer.invoke('aitab-ofm-status'),
  /** 拉起 Our Free Model（未运行则启动并等待就绪） */
  startOfm: () => ipcRenderer.invoke('aitab-ofm-start'),
  /** 桌宠（小黑）状态：{ supported, running, pid, enabled, exe, lastError, ... } */
  petStatus: () => ipcRenderer.invoke('aitab-pet-status'),
  /** 桌宠控制：op = status | start | stop | restart | enable | disable */
  petControl: (op) => ipcRenderer.invoke('aitab-pet-control', op),
  /** 桌宠状态变化（进程退出 / 开关切换）时回调 */
  onPetChanged: (cb) => ipcRenderer.on('aitab-pet-changed', () => cb()),
  /** 在屏幕正中显示抽号结果浮层（独立透明窗口，不打开主窗口） */
  showRollFlash: (payload) => ipcRenderer.invoke('aitab-overlay-rollflash', payload),
  /** 打开独立浮层：name = timer（小黑头顶迷你计时）| screen（快速识别屏幕） */
  openOverlay: (name) => ipcRenderer.invoke('aitab-overlay-open', name),
  /** 关闭浮层（隐藏窗口，下次复用） */
  closeOverlay: (name) => ipcRenderer.invoke('aitab-overlay-close', name),
  /** 截取当前屏幕，返回 { ok, dataUrl, width, height } */
  captureScreen: () => ipcRenderer.invoke('aitab-capture-screen'),
  /** 浮层数据推送（rollcall 的抽号结果 / open 事件） */
  onOverlayData: (cb) => ipcRenderer.on('aitab-overlay-data', (_e, data) => cb(data)),
  /** 从浮层打开主界面并切到指定页面（home/files/ai/tools/settings） */
  openMain: (view) => ipcRenderer.invoke('aitab-open-main', view),
  /** 主进程要求主界面切页时回调 */
  onNavigate: (cb) => ipcRenderer.on('aitab-navigate', (_e, view) => cb(view)),
})
