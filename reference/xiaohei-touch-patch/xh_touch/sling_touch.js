// xh-sling-touch: touch-friendly slingshot release-to-fire on Heixiu.
//
// Problem: Heixiu slingshot mode (menu 'hxsling' -> PointerFsm.startMenuSling) is
// designed for mouse: fromMenu=true keeps PointerFsm.down.what==='sling', mouse
// movement aims via Heixiu.slingMove, and a left mousedown immediately fires via
// finishSling -> Heixiu.slingRelease. On a touch screen the first contact either:
//   - arrives as pointerdown (touch) which the original listener treats as a new
//     gesture -> cancelPointer() (slingCancel!) + normal pet/heixiu press; or
//   - arrives as left mousedown (TouchCatcher / relay / synthesized) -> hits the
//     fromMenu left-button branch and fires IMMEDIATELY on finger down.
//
// Fix (touch only; mouse left/right and mouse hover aiming stay 100% original):
//   - While PointerFsm.down.what === 'sling', intercept primary touch
//     pointerdown/pointermove/pointerup in window capture phase before the app's
//     own bubble listeners, and never call cancelPointer on touch down.
//   - Touch down starts aiming; moving the finger pulls the band continuously via
//     Heixiu.slingMove(hx, x, y) (pull back from anchor to aim, original physics).
//   - Releasing the finger fires through the app's own finishSling path by calling
//     PointerFsm.onDown({button:0, clientX, clientY}, true) on touch-up, which for
//     fromMenu runs Heixiu.slingRelease + full cleanup (down=null, hx-overlay off,
//     setInteractive(false)). A tiny pull within cancelRadius still auto-cancels
//     via original slingRelease logic; pointercancel uses official cancelPointer.
//   - Synthetic/relay companion mouse events during the gesture and for 450ms
//     after release are swallowed so they can never trigger a left-click fire.
//   - hx_touch_menu.js also checks sling mode so it never hijacks slingshot touches.
//
// The protected app archive and TouchCatcher.exe are not modified.

(function () {
  if (typeof window === 'undefined' || window.__xhSlingTouch) return;
  if (typeof ipcRenderer === 'undefined' || typeof process === 'undefined' || !process.versions || !process.versions.electron) return;
  window.__xhSlingTouch = true;

  var g = null;                 // 当前正在拉皮筋的触摸手势
  var seq = 0;
  var lastTouchEndAt = 0;       // 最近一次触摸抬起时间（屏蔽随后补发的鼠标消息）

  function nowMs() {
    try { return performance.now(); } catch (_) { return Date.now(); }
  }
  function log(msg) {
    try { ipcRenderer.send('xh-patch:log', '[sling-touch] ' + msg); } catch (_) {}
  }

  function isSlingActive() {
    try {
      var pf = window.PointerFsm || (typeof PointerFsm !== 'undefined' ? PointerFsm : null);
      return !!(pf && pf.down && pf.down.what === 'sling');
    } catch (_) { return false; }
  }

  function getPf() {
    try { return window.PointerFsm || (typeof PointerFsm !== 'undefined' ? PointerFsm : null); } catch (_) { return null; }
  }

  function slingTarget() {
    try {
      var pf = getPf();
      if (pf && pf.down && pf.down.hx) return pf.down.hx;
      if (typeof Heixiu !== 'undefined' && Heixiu.list) {
        for (var i = 0; i < Heixiu.list.length; i++) {
          if (Heixiu.list[i] && Heixiu.list[i].sling && Heixiu.list[i].st === 'sling') return Heixiu.list[i];
        }
      }
    } catch (_) {}
    return null;
  }

  function menuOpenNow() {
    try { if (typeof menuOpen !== 'undefined' && menuOpen) return true; } catch (_) {}
    try { if (window.Menu2 && typeof window.Menu2.isOpen === 'function' && window.Menu2.isOpen()) return true; } catch (_) {}
    return false;
  }

  function inputBlocked() {
    try { if (typeof World !== 'undefined' && World.pointerBlocked) return true; } catch (_) {}
    try { if (typeof World !== 'undefined' && typeof World.off === 'function' && World.off()) return true; } catch (_) {}
    try { if (typeof EnvPolicy !== 'undefined' && typeof EnvPolicy.inputBlocked === 'function' && EnvPolicy.inputBlocked()) return true; } catch (_) {}
    try { if (typeof window.__xhFsPauseState === 'function' && window.__xhFsPauseState()) return true; } catch (_) {}
    return false;
  }

  function setCursor(x, y) {
    try { if (typeof cursor !== 'undefined' && cursor) { cursor.x = x; cursor.y = y; } } catch (_) {}
    try { if (typeof World !== 'undefined' && World.cursor) { World.cursor.x = x; World.cursor.y = y; } } catch (_) {}
  }

  function aimAt(x, y) {
    var hx = slingTarget();
    if (!hx || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    setCursor(x, y);
    try {
      if (typeof Heixiu !== 'undefined' && typeof Heixiu.slingMove === 'function') {
        return !!Heixiu.slingMove(hx, x, y);
      }
    } catch (e) {
      log('slingMove err: ' + (e && e.message));
    }
    return false;
  }

  // 官方收尾取消：内部会对 what==='sling' 调 Heixiu.slingCancel + setInteractive(false) + hx-overlay off
  function cancelSlingOfficial() {
    try { if (typeof window.cancelPointer === 'function') { window.cancelPointer(); return; } } catch (_) {}
    try { var pf = getPf(); if (pf) pf.cancelPointer(); } catch (_) {}
  }

  // 松手发射：复用原程序 fromMenu 左键收口 _0x1884b2（slingRelease + 全部状态/悬浮层清理）
  function releaseSlingOfficial(s, x, y) {
    var pf = getPf();
    if (!pf || !isSlingActive()) return false;
    var ok = false;
    try {
      pf.onDown({ clientX: x, clientY: y, button: 0, buttons: 0, isTrusted: false }, true);
      ok = true;
    } catch (e) {
      log('release onDown err: ' + (e && e.message));
    }
    // 兜底：若不是 fromMenu 导致 onDown 未走 finishSling，则直接 slingRelease 后 cancelPointer 收尾
    if (isSlingActive()) {
      try { if (typeof Heixiu !== 'undefined' && Heixiu.slingRelease) Heixiu.slingRelease(s.hx, x, y); } catch (_) {}
      cancelSlingOfficial();
    }
    return ok;
  }

  function swallowMouseDuringOrAfterTouch(ev) {
    if (g) {
      try { ev.preventDefault(); } catch (_) {}
      ev.stopImmediatePropagation();
      return true;
    }
    var t = nowMs();
    var fromTouch = !!(ev && ev.sourceCapabilities && ev.sourceCapabilities.firesTouchEvents);
    if (t - lastTouchEndAt < 450 || fromTouch) {
      // 仅当当前是弹弓模式（或刚结束的弹弓触摸 450ms 内）吞掉鼠标事件；平时完全不动
      if (isSlingActive() || t - lastTouchEndAt < 450) {
        try { ev.preventDefault(); } catch (_) {}
        ev.stopImmediatePropagation();
        return true;
      }
    }
    return false;
  }

  window.__xhSlingTouchState = function () {
    return g ? { pointerId: g.pointerId, uid: g.uid, lastX: g.lastX, lastY: g.lastY, aiming: true } : null;
  };
  // 供 touch_relay 保持 TouchCatcher 稳定：手指按住期间不中途收起补发 cancel
  window.__xhSlingTouchGuard = function () { return !!g; };

  window.addEventListener('pointerdown', function (ev) {
    try {
      if (ev.pointerType !== 'touch') return;
      if (ev.button != null && ev.button !== 0) return;
      if (ev.isPrimary === false) return;
      if (!isSlingActive()) return;
      if (menuOpenNow() || inputBlocked()) return;

      if (g) {
        // 第二根手指再碰屏幕：只吞掉它的 down，绝不触发原程序 cancelPointer 打断拉弓
        try { ev.preventDefault(); } catch (_) {}
        ev.stopImmediatePropagation();
        return;
      }

      try { ev.preventDefault(); } catch (_) {}
      ev.stopImmediatePropagation();

      var x = ev.clientX, y = ev.clientY, t = nowMs();
      seq++;
      g = {
        id: seq,
        pointerId: ev.pointerId,
        realTouch: ev.isTrusted !== false && ev.pointerId !== 7001,
        hx: slingTarget(),
        uid: (slingTarget() && slingTarget().uid) || null,
        startX: x, startY: y, lastX: x, lastY: y,
        startT: t, lastEventT: t
      };
      try { var pf = getPf(); if (pf && pf.touchId != null) pf.touchId = null; } catch (_) {}
      aimAt(x, y);
      log('sling touch down -> start aiming at ' + Math.round(x) + ',' + Math.round(y) + ' (will fire on release)');
    } catch (e) {
      log('down err: ' + (e && e.message));
    }
  }, true);

  window.addEventListener('pointermove', function (ev) {
    if (!g) return;
    if (ev.pointerType && ev.pointerType !== 'touch') return;
    if (ev.pointerId !== g.pointerId) {
      // 中继 TouchCatcher 隐藏后，后续移动改由主窗口原生触摸送达时平滑接管 pointerId
      if (!g.realTouch && ev.pointerType === 'touch') {
        g.pointerId = ev.pointerId;
        g.realTouch = true;
      } else return;
    }
    try { ev.preventDefault(); } catch (_) {}
    ev.stopImmediatePropagation();

    var x = ev.clientX, y = ev.clientY;
    g.lastX = x; g.lastY = y; g.lastEventT = nowMs();
    g.relayCancelAt = 0;
    aimAt(x, y);
  }, true);

  function onFinish(ev, isCancel) {
    if (!g) return;
    if (ev.pointerType && ev.pointerType !== 'touch') return;
    if (ev.pointerId !== g.pointerId) {
      if (!g.realTouch && ev.pointerType === 'touch') { g.pointerId = ev.pointerId; g.realTouch = true; }
      else return;
    }
    try { ev.preventDefault(); } catch (_) {}
    ev.stopImmediatePropagation();

    var t = nowMs();
    if (typeof ev.clientX === 'number' && isFinite(ev.clientX)) { g.lastX = ev.clientX; g.lastY = ev.clientY; }

    if (isCancel) {
      if (ev.isTrusted === false) {
        // 中继窗隐藏时补发的合成 cancel：不是真实抬手，忽略并等后续 move/up 接管或看门狗收尾
        g.relayCancelAt = t;
        log('ignore synthetic relay pointercancel during sling');
        return;
      }
      var sg = g;
      g = null;
      lastTouchEndAt = t;
      cancelSlingOfficial();
      log('real pointercancel -> sling cancelled cleanly');
      return;
    }

    var s = g;
    g = null;
    lastTouchEndAt = t;
    if (isSlingActive()) {
      releaseSlingOfficial(s, s.lastX, s.lastY);
      log('finger released -> sling fire on release at ' + Math.round(s.lastX) + ',' + Math.round(s.lastY));
    } else {
      log('sling already ended before release -> no-op');
    }
  }

  window.addEventListener('pointerup', function (ev) { onFinish(ev, false); }, true);
  window.addEventListener('pointercancel', function (ev) { onFinish(ev, true); }, true);

  // 鼠标事件过滤：真实鼠标左键在弹弓模式下照常即点即发射、右键照常取消；
  // 仅吞掉“触摸手势进行中 / 触摸刚结束 450ms 内 / 带触屏合成标记”的左键鼠标流。
  window.addEventListener('mousedown', function (ev) {
    if (ev.button === 2 || (ev.button != null && ev.button !== 0)) {
      // 右键取消：若还挂着触摸拉弓手势，同步清掉手势状态（让右键走完官方取消，不再松手发射）
      if (g && ev.button === 2) { g = null; lastTouchEndAt = nowMs(); }
      return;
    }
    swallowMouseDuringOrAfterTouch(ev);
  }, true);
  window.addEventListener('mouseup', function (ev) { swallowMouseDuringOrAfterTouch(ev); }, true);
  window.addEventListener('click', function (ev) { swallowMouseDuringOrAfterTouch(ev); }, true);
  window.addEventListener('dblclick', function (ev) { swallowMouseDuringOrAfterTouch(ev); }, true);
  window.addEventListener('contextmenu', function (ev) {
    if (g || nowMs() - lastTouchEndAt < 450) {
      try { ev.preventDefault(); } catch (_) {}
      ev.stopImmediatePropagation();
    }
  }, true);

  // 弹弓若被外部结束（召回、菜单切换、全屏隐藏取消等），立即清掉本地触摸手势与 guard，
  // 不再残留 15s，也避免稍后看门狗误调全局 cancelPointer 打断用户的新手势。
  function clearIfSlingEnded() {
    if (!g || isSlingActive()) return;
    g = null;
    lastTouchEndAt = nowMs();
    log('sling ended externally -> clear touch gesture state');
  }
  try {
    var B = window.Bus || (typeof Bus !== 'undefined' ? Bus : null);
    if (B && typeof B.on === 'function') {
      B.on('hx:sling-end', function () { clearIfSlingEnded(); });
      B.on('hx:recall', function () { clearIfSlingEnded(); });
    }
  } catch (_) {}

  // 看门狗：中继 cancel 后 2.5s 无后续接续，或 15s 完全无事件 -> 仅在弹弓仍活跃时官方取消收尾
  setInterval(function () {
    if (!g) return;
    if (!isSlingActive()) { clearIfSlingEnded(); return; }
    var t = nowMs();
    if (g.relayCancelAt && t - g.relayCancelAt > 2500) {
      g = null;
      lastTouchEndAt = t;
      if (isSlingActive()) cancelSlingOfficial();
      log('watchdog: cancel after uncontinued relay cancel');
      return;
    }
    if (t - g.lastEventT > 15000) {
      g = null;
      lastTouchEndAt = t;
      if (isSlingActive()) cancelSlingOfficial();
      log('watchdog: cancel after 15s silent touch');
    }
  }, 500);
})();
