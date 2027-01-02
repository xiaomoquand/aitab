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
})
