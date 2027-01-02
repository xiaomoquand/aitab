// xh-touch: local-only touch responsiveness patch loader.
// Loaded from the unpacked koffi entry so the protected app archive and the
// files covered by the app's code check stay untouched.
'use strict';

if (!global.__xhTouchInstalled) {
  global.__xhTouchInstalled = true;
  try {
    const path = require('path');
    const fs = require('fs');
    const electron = require('electron');
    const app = electron.app;
    const BrowserWindow = electron.BrowserWindow;
    const ipcMain = electron.ipcMain;

    const hwndOf = (w) => {
      const b = w.getNativeWindowHandle();
      return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
    };

    const touchCatch = require(path.join(__dirname, 'touch_catch.js')).create({
      BrowserWindow: BrowserWindow,
      ipcMain: ipcMain,
      screen: electron.screen,
      app: app,
      path: path,
      loadNative: () => require(path.join(process.resourcesPath, 'app.asar', 'node_modules', 'koffi')),
      hwndOf: hwndOf,
      getOwnWindows: () => {
        try { return BrowserWindow.getAllWindows().map((w) => [w, 0]); } catch (_) { return []; }
      }
    });

    const quietWatch = require(path.join(__dirname, 'quiet_watch.js')).create({
      app: app,
      ipcMain: ipcMain,
      screen: electron.screen,
      BrowserWindow: BrowserWindow,
      path: path,
      fs: fs,
      hwndOf: hwndOf
    });

    let mainWin = null;
    const sources = {};
    function source(name) {
      if (sources[name] === undefined) sources[name] = fs.readFileSync(path.join(__dirname, name), 'utf8');
      return sources[name];
    }
    function run(wc, name, tag) {
      try {
        if (!wc || wc.isDestroyed()) return;
        const p = wc.executeJavaScript(source(name), true);
        if (p && p.catch) p.catch((e) => console.log('[xh-touch] ' + tag + ' inject failed', e && e.message || e));
      } catch (e) {
        console.log('[xh-touch] ' + tag + ' inject error', e && e.message || e);
      }
    }
    function injectRelay(wc) {
      run(wc, 'touch_relay.js', 'relay');
      run(wc, 'dblclick_menu.js', 'dbl');
      run(wc, 'hx_touch_menu.js', 'hxmenu');
      run(wc, 'sling_touch.js', 'slings');
      run(wc, 'quiet_mode.js', 'quiet');
      run(wc, 'petwake.js', 'petwake');
      run(wc, 'pet_control.js', 'pet-control');
      run(wc, 'toolbox_menu.js', 'toolbox-menu');
      run(wc, 'fs_pause.js', 'fspause');
    }
    function injectSettings(wc) {
      run(wc, 'quiet_ui.js', 'quiet-ui');
    }

    function urlOf(win) {
      try {
        const u = win.webContents.getURL();
        return typeof u === 'string' ? u : '';
      } catch (_) {
        return '';
      }
    }
    function looksLikeSettingsWindow(win) {
      if (/settings\.html/i.test(urlOf(win))) return true;
      try {
        const t = win.getTitle();
        if (typeof t === 'string' && /小黑设置/.test(t)) return true;
      } catch (_) {}
      return false;
    }
    function looksLikePetWindow(win) {
      try {
        if (!win || win.isDestroyed()) return false;
        if (looksLikeSettingsWindow(win)) return false;
        const wc = win.webContents;
        if (!wc || wc.isDestroyed()) return false;
        const prefs = typeof wc.getLastWebPreferences === 'function' ? wc.getLastWebPreferences() : null;
        if (!prefs) return false;
        const args = Array.isArray(prefs.additionalArguments) ? prefs.additionalArguments : [];
        if (args.indexOf('--xh-touch-catcher') >= 0) return false;
        if (args.indexOf('--xh-packaged') >= 0 || args.indexOf('--xh-beta') >= 0) return true;
        if (!prefs.nodeIntegration) return false;
        const size = win.getSize();
        return size[0] >= 800 && size[1] >= 500;
      } catch (_) {
        return false;
      }
    }
    function bindPet(win) {
      if (!looksLikePetWindow(win)) return;
      if (mainWin && mainWin !== win && !mainWin.isDestroyed()) return;
      if (mainWin === win) return;
      mainWin = win;
      touchCatch.bind(win);
      try { quietWatch.bindPet(win); } catch (e) { console.log('[xh-quiet] bind failed', e && e.message || e); }
      try {
        const wc = win.webContents;
        wc.on('dom-ready', () => injectRelay(wc));
        wc.on('did-finish-load', () => injectRelay(wc));
        if (!wc.isLoading()) injectRelay(wc);
        console.log('[xh-touch] bound pet window');
      } catch (e) {
        console.log('[xh-touch] relay attach failed', e && e.message || e);
      }
    }
    function bindSettings(win) {
      if (!win || win.isDestroyed()) return;
      if (win.__xhQuietSettingsBound) return;
      win.__xhQuietSettingsBound = true;
      try { quietWatch.bindSettings(win); } catch (_) {}
      try {
        const wc = win.webContents;
        wc.on('dom-ready', () => injectSettings(wc));
        wc.on('did-finish-load', () => injectSettings(wc));
        if (!wc.isLoading()) injectSettings(wc);
        console.log('[xh-touch] bound settings window');
      } catch (e) {
        console.log('[xh-touch] settings attach failed', e && e.message || e);
      }
    }
    function bind(win) {
      try {
        if (!win || win.isDestroyed()) return;
        if (looksLikeSettingsWindow(win)) { bindSettings(win); return; }
        bindPet(win);
        // URL 在创建时可能还是空的，等加载完再判定一次
        try {
          const wc = win.webContents;
          wc.on('did-finish-load', () => {
            try { if (looksLikeSettingsWindow(win)) bindSettings(win); } catch (_) {}
          });
        } catch (_) {}
      } catch (_) {}
    }

    app.on('browser-window-created', (_e, win) => { try { bind(win); } catch (_) {} });
    if (app.isReady()) {
      try { for (const w of BrowserWindow.getAllWindows()) bind(w); } catch (_) {}
    } else {
      app.whenReady().then(() => {
        try { for (const w of BrowserWindow.getAllWindows()) bind(w); } catch (_) {}
      });
    }
    console.log('[xh-touch] installed');
  } catch (e) {
    try { console.error('[xh-touch] install failed', e && e.stack || e); } catch (_) {}
  }
}
