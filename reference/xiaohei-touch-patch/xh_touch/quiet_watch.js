// xh-quiet-watch: main-process side of the "stay quiet in a corner" feature.
// It reuses the window snapshot the app already publishes to the pet renderer
// (channel `wins` — verified in main/window_watch.js, sent on every window
// change, NOT on a timer) instead of enumerating windows itself, tracks how long
// the mouse has been still, and pushes a single quiet/awake decision to the pet
// renderer plus a status copy to every settings window.
'use strict';

const IDLE_RELEASE_MS = 180000; // 鼠标静止满 3 分钟自动解除
const ENTER_HOLD_MS = 1500;     // 触发条件需持续这么久才进入安静，避免抖动
const POLL_MS = 1000;

const DEFAULTS = { onMax: false, onFocus: false, corner: 'right' };
const CORNERS = ['right', 'left', 'stay'];

function create(ctx) {
  const app = ctx.app;
  const ipcMain = ctx.ipcMain;
  const screen = ctx.screen;
  const BrowserWindow = ctx.BrowserWindow;
  const path = ctx.path;
  const fs = ctx.fs;

  let cfg = Object.assign({}, DEFAULTS);
  let cfgPath = null;
  let petWin = null;
  let timer = null;
  let snap = null;          // { anyMax, hasFocus, fullscreen }
  let snapAt = 0;
  let snapCount = 0;
  let lastCursor = null;
  let lastMoveAt = Date.now();
  let triggerSince = 0;
  let idleLatched = false;  // 鼠标静止已触发过解除，等鼠标再动才允许重新进入
  let quiet = false;
  let reason = '';
  let lastWhy = '';        // 最近一次状态变化的原因，给设置页显示用
  let handlersBound = false;
  let lastStatLogAt = 0;
  const settingsWins = new Set();

  function log() {
    try { console.log.apply(console, ['[xh-quiet]'].concat(Array.prototype.slice.call(arguments))); } catch (_) {}
  }

  // ---------- config ----------
  function cfgFile() {
    if (!cfgPath) cfgPath = path.join(app.getPath('userData'), 'xh-quiet.json');
    return cfgPath;
  }
  function load() {
    try {
      const o = JSON.parse(fs.readFileSync(cfgFile(), 'utf8'));
      if (o && typeof o === 'object') {
        if (typeof o.onMax === 'boolean') cfg.onMax = o.onMax;
        if (typeof o.onFocus === 'boolean') cfg.onFocus = o.onFocus;
        if (CORNERS.indexOf(o.corner) >= 0) cfg.corner = o.corner;
      }
    } catch (_) {}
  }
  function save() {
    try {
      fs.mkdirSync(path.dirname(cfgFile()), { recursive: true });
      fs.writeFileSync(cfgFile(), JSON.stringify(cfg, null, 2), 'utf8');
    } catch (e) {
      log('save failed', String(e && e.message || e));
    }
  }
  function applyCfg(next) {
    if (!next || typeof next !== 'object') return;
    if (typeof next.onMax === 'boolean') cfg.onMax = next.onMax;
    if (typeof next.onFocus === 'boolean') cfg.onFocus = next.onFocus;
    if (CORNERS.indexOf(next.corner) >= 0) cfg.corner = next.corner;
    log('cfg saved', JSON.stringify(cfg));
    save();
    triggerSince = 0;
    push();
  }

  // ---------- window snapshot ----------
  function ownHwnds() {
    const set = new Set();
    try {
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w || w.isDestroyed()) continue;
        try { set.add(Number(ctx.hwndOf(w))); } catch (_) {}
      }
    } catch (_) {}
    return set;
  }

  function onSnap(p) {
    if (!p || typeof p !== 'object') return;
    const own = ownHwnds();
    const list = Array.isArray(p.list) ? p.list : [];
    let anyMax = false;
    for (const w of list) {
      if (!w) continue;
      const id = Number(w.id);
      if (!Number.isFinite(id) || own.has(id)) continue;
      if (w.max) { anyMax = true; break; }
    }
    let hasFocus = false;
    if (p.fg != null) {
      const fg = Number(p.fg);
      if (Number.isFinite(fg) && !own.has(fg)) {
        for (const w of list) {
          if (w && Number(w.id) === fg) { hasFocus = true; break; }
        }
      }
    }
    const prevFs = snap ? snap.fullscreen : false;
    snap = { anyMax: anyMax, hasFocus: hasFocus, fullscreen: !!p.fullscreen };
    snapAt = Date.now();
    snapCount++;
    if (snap.fullscreen !== prevFs) push(); // 全屏翻转时立即同步给安静位置与全屏暂停脚本
    if (snapCount === 1 || quiet) {
      log('wins snapshot #' + snapCount + ' list=' + list.length + ' anyMax=' + (anyMax ? 1 : 0) +
        ' hasFocus=' + (hasFocus ? 1 : 0) + ' fg=' + p.fg + ' fullscreen=' + (p.fullscreen ? 1 : 0));
    }
  }

  function watchPetWebContents(wc) {
    if (!wc || wc.__xhQuietWatched) return;
    wc.__xhQuietWatched = true;
    try {
      const orig = wc.send;
      if (typeof orig !== 'function') { log('wc.send missing'); return; }
      wc.send = function (channel) {
        if (channel === 'wins' || channel === 'windowWatch') {
          try { onSnap(arguments[1]); } catch (_) {}
        }
        return orig.apply(this, arguments);
      };
      log('wrapped wc.send on pet window (watching channel "wins")');
    } catch (e) {
      log('wrap send failed', String(e && e.message || e));
    }
  }

  // ---------- decision ----------
  function state() {
    return {
      quiet: quiet,
      reason: reason,
      lastWhy: lastWhy,
      corner: cfg.corner,
      fullscreen: !!(snap && snap.fullscreen),
      cfg: Object.assign({}, cfg)
    };
  }

  function sendTo(win, channel, payload) {
    try {
      if (!win || win.isDestroyed()) return;
      const wc = win.webContents;
      if (!wc || wc.isDestroyed()) return;
      wc.send(channel, payload);
    } catch (_) {}
  }

  function push() {
    const s = state();
    sendTo(petWin, 'xh-quiet:state', s);
    for (const w of settingsWins) sendTo(w, 'xh-quiet:status', s);
  }

  function setQuiet(v, why) {
    if (quiet === v) return;
    quiet = v;
    reason = v ? why : '';
    lastWhy = why || '';
    triggerSince = 0;
    log(v ? 'quiet ON (' + why + ')' : 'quiet OFF (' + why + ')', JSON.stringify({ cfg: cfg, snap: snap }));
    push();
  }

  function tick() {
    const now = Date.now();

    // 鼠标是否移动
    let moved = false;
    try {
      const p = screen.getCursorScreenPoint();
      if (!lastCursor || p.x !== lastCursor.x || p.y !== lastCursor.y) {
        lastCursor = { x: p.x, y: p.y };
        lastMoveAt = now;
        moved = true;
      }
    } catch (_) {}
    if (moved) idleLatched = false;

    const enabled = cfg.onMax || cfg.onFocus;
    if (enabled && now - lastStatLogAt >= 15000) {
      lastStatLogAt = now;
      log('stat snap=' + (snap ? ('max=' + (snap.anyMax ? 1 : 0) + ',focus=' + (snap.hasFocus ? 1 : 0) + ',fs=' + (snap.fullscreen ? 1 : 0) + ',ageMs=' + (now - snapAt)) : 'none') +
        ' quiet=' + (quiet ? 1 : 0) + ' idleMs=' + (now - lastMoveAt) + ' latched=' + (idleLatched ? 1 : 0));
    }

    if (!enabled) {
      triggerSince = 0;
      idleLatched = false;
      if (quiet) setQuiet(false, 'disabled');
      return;
    }

    // 没快照时：已经处于安静则不因缺快照而打断，否则等快照
    if (!snap) {
      if (!quiet) triggerSince = 0;
      return;
    }

    let want = false;
    let why = '';
    if (!snap.fullscreen) {
      if (cfg.onMax && snap.anyMax) { want = true; why = 'max'; }
      else if (cfg.onFocus && snap.hasFocus) { want = true; why = 'focus'; }
    }

    if (!want || snap.fullscreen) {
      // wins 在窗口开关/移动/最大化/焦点变化时都会推，最新一份快照即当前事实
      const cause = snap.fullscreen ? 'fullscreen' : 'clear';
      triggerSince = 0;
      idleLatched = false;
      if (quiet) setQuiet(false, cause);
      return;
    }

    if (quiet) {
      // 安静期间：鼠标静止满 3 分钟就自动解除
      if (!idleLatched && now - lastMoveAt >= IDLE_RELEASE_MS) {
        idleLatched = true;
        setQuiet(false, 'idle');
      }
      return;
    }

    if (idleLatched) return; // 等鼠标动了再重新进入

    if (!triggerSince) triggerSince = now;
    if (now - triggerSince >= ENTER_HOLD_MS) setQuiet(true, why);
  }

  function ensureTimer() {
    if (timer) return;
    timer = setInterval(tick, POLL_MS);
    try { timer.unref && timer.unref(); } catch (_) {}
  }

  // ---------- ipc ----------
  function bindIpc() {
    if (handlersBound) return;
    handlersBound = true;
    try {
      ipcMain.handle('xh-quiet:get', function () { return state(); });
    } catch (e) {
      log('handle failed', String(e && e.message || e));
    }
    try {
      ipcMain.on('xh-quiet:set', function (_e, next) { applyCfg(next); });
    } catch (e) {
      log('on failed', String(e && e.message || e));
    }
    // 渲染端补丁脚本的诊断日志也写进 pet.log，便于排查
    try {
      ipcMain.on('xh-patch:log', function (_e, msg) {
        try { console.log('[page-patch] ' + String(msg).slice(0, 300)); } catch (_) {}
      });
    } catch (_) {}
  }

  // ---------- public ----------
  function bindPet(win) {
    if (!win || win.isDestroyed()) return;
    petWin = win;
    try { watchPetWebContents(win.webContents); } catch (_) {}
    ensureTimer();
    push();
  }

  function bindSettings(win) {
    if (!win || win.isDestroyed()) return;
    settingsWins.add(win);
    try {
      win.on('closed', function () { settingsWins.delete(win); });
    } catch (_) {}
    sendTo(win, 'xh-quiet:status', state());
  }

  load();
  bindIpc();
  ensureTimer();
  log('module loaded, cfg=' + JSON.stringify(cfg));

  return {
    bindPet: bindPet,
    bindSettings: bindSettings,
    state: state,
    applyCfg: applyCfg,
    _internals: { tick: tick, onSnap: onSnap }
  };
}

module.exports = { create: create };
