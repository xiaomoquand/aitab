// xh-fs-pause: when another app enters true fullscreen (reported on the app's
// own `wins` snapshot channel as `fullscreen: true`), hide the pet AND pause its
// main simulation loop instead of letting it run invisibly in the background.
// How it works:
//   1. EnvPolicy.push('xh-fs-pause', { hidden, showInFullscreen:false, muteAll, quietWatch })
//      -> World.off() becomes true immediately (renderOff / inputBlocked / sound
//         muted via the app's own Bus 'env:change' listener). Pop removes only our
//         layer, never touching the user's own settings or quiet-mode layers.
//   2. requestAnimationFrame gate -> holds the pending `frame` callback(s) while
//      paused and resumes them via native rAF on exit. Because app.js clamps dt
//      to <= 0.05s, resuming after minutes has no simulation jump; the held frame
//      does not reschedule itself, so while paused zero rAF callbacks run at all.
(function () {
  if (typeof window === 'undefined' || window.__xhFsPause) return;
  if (typeof ipcRenderer === 'undefined') return;
  window.__xhFsPause = true;

  var SRC = 'xh-fs-pause';
  var paused = false;
  var held = [];
  var gotWins = false;
  var lastFull = false;

  // 保留可见：用户自己的「全屏时也显示」设置，或工具箱联动桥（xh-petwake）要求全屏时露出桌宠
  function shouldKeepVisible() {
    try { if (typeof World !== 'undefined' && World && World.showFull) return true; } catch (_) {}
    try { if (typeof window.__xhPetwakeKeepVisible === 'function' && window.__xhPetwakeKeepVisible()) return true; } catch (_) {}
    return false;
  }

  function report(msg) {
    try { ipcRenderer.send('xh-patch:log', '[fs-pause] ' + msg); } catch (_) {}
  }

  function mainCanvas() {
    try {
      if (typeof canvas !== 'undefined' && canvas && typeof canvas.getContext === 'function') return canvas;
    } catch (_) {}
    try { return document.getElementById('c') || document.querySelector('canvas'); } catch (_) { return null; }
  }

  function clearCanvas() {
    try {
      var c = mainCanvas();
      if (!c) return;
      var g = c.getContext('2d');
      if (!g) return;
      g.save();
      try { g.setTransform(1, 0, 0, 1, 0, 0); } catch (_) {}
      g.clearRect(0, 0, c.width, c.height);
      g.restore();
    } catch (_) {}
  }

  var nativeRAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (cb) {
    if (typeof cb !== 'function') return nativeRAF(cb);
    if (!paused) return nativeRAF(cb);
    // Register a real native rAF id so cancelAnimationFrame(id) keeps working.
    // When the gate fires during pause it stores cb without invoking it, which
    // stops self-rescheduling loops (like app.js's `frame`) after at most 1 frame.
    return nativeRAF(function (ts) {
      if (paused) {
        if (held.indexOf(cb) < 0) held.push(cb);
        clearCanvas();
        return;
      }
      cb(ts);
    });
  };

  function pushTouchBoxesNow() {
    try {
      if (typeof window.__xhTouchPushNow === 'function') { window.__xhTouchPushNow(); return; }
    } catch (_) {}
    try { ipcRenderer.send('xh-catch-boxes', []); } catch (_) {}
  }

  function enter() {
    paused = true; // flip gate before touching policy so no frame slips through later
    // TypePad 的 T() 是 performance.now() 墙钟，暂停期间 tick 不跑；记录 _menuPauseAt，
    // 退出全屏时用官方 pauseStartIntent(false) 补偿时长，避免 typingWant/runStart 超期被误清或瞬发。
    try { if (typeof TypePad !== 'undefined' && typeof TypePad.pauseStartIntent === 'function') TypePad.pauseStartIntent(true); } catch (_) {}
    try {
      if (typeof EnvPolicy !== 'undefined' && typeof EnvPolicy.push === 'function') {
        EnvPolicy.push(SRC, { hidden: true, showInFullscreen: false, muteAll: true, quietWatch: true });
      }
    } catch (e) {
      report('EnvPolicy.push error: ' + (e && e.message));
    }
    // Release any in-progress pointer/drag state so the pet never resumes mid-drag.
    try { if (typeof cancelPointer === 'function') cancelPointer(); } catch (_) {}
    try {
      if (typeof menuOpen !== 'undefined' && menuOpen) ipcRenderer.send('menu-close');
    } catch (_) {}
    try { document.body.classList.add('xh-off'); } catch (_) {} // original CSS hides <video> under xh-off
    clearCanvas();
    pushTouchBoxesNow();
    report('fullscreen ON -> hidden & paused (EnvPolicy.renderOff=' +
      (typeof EnvPolicy !== 'undefined' && EnvPolicy.renderOff ? EnvPolicy.renderOff() : '?') + ')');
  }

  function leave() {
    paused = false;
    try { if (typeof TypePad !== 'undefined' && typeof TypePad.pauseStartIntent === 'function') TypePad.pauseStartIntent(false); } catch (_) {}
    try {
      if (typeof EnvPolicy !== 'undefined' && typeof EnvPolicy.pop === 'function') EnvPolicy.pop(SRC);
    } catch (e) {
      report('EnvPolicy.pop error: ' + (e && e.message));
    }
    var list = held.slice();
    held.length = 0;
    for (var i = 0; i < list.length; i++) {
      try { nativeRAF(list[i]); } catch (_) {}
    }
    var offNow = false;
    try { offNow = typeof World !== 'undefined' && typeof World.off === 'function' && World.off(); } catch (_) {}
    if (!offNow) {
      try { document.body.classList.remove('xh-off'); } catch (_) {}
    }
    report('fullscreen OFF -> resumed, restored callbacks=' + list.length);
  }

  function setPaused(v) {
    v = !!v;
    if (v === paused) return;
    if (v) enter();
    else leave();
  }

  function apply() {
    setPaused(lastFull && !shouldKeepVisible());
    if (!paused) {
      var off = false;
      try { off = typeof World !== 'undefined' && typeof World.off === 'function' && World.off(); } catch (_) {}
      if (!off) { try { document.body.classList.remove('xh-off'); } catch (_) {} }
    }
  }

  window.__xhFsPauseState = function () { return paused; };
  window.__xhFsPauseRecheck = apply;

  ipcRenderer.on('wins', function (_e, p) {
    if (p && typeof p === 'object') {
      gotWins = true;
      lastFull = !!p.fullscreen;
      apply();
    }
  });
  ipcRenderer.on('xh-quiet:state', function (_e, s) {
    if (s && typeof s.fullscreen === 'boolean') {
      lastFull = s.fullscreen;
      apply();
    }
  });

  try {
    var p = ipcRenderer.invoke('xh-quiet:get');
    if (p && typeof p.then === 'function') {
      p.then(function (s) {
        if (!gotWins && s && typeof s.fullscreen === 'boolean') {
          lastFull = s.fullscreen;
          apply();
        }
      }).catch(function () {});
    }
  } catch (_) {}
})();
