const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  getAutostart: () => ipcRenderer.invoke('get-autostart'),
  setAutostart: (enable) => ipcRenderer.invoke('set-autostart', enable),
  openAbout: () => ipcRenderer.invoke('open-about'),
  quit: () => ipcRenderer.send('app-quit')
})
