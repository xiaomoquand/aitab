// xh-touch-relay: lets touches (and mouse input) that land on the pet work on the
// first contact even when the main full-screen overlay is click-through. The main
// process places a small catcher window over the pet's interactive boxes; this
// script feeds its pointer events into the existing PointerFsm listeners as DOM
// events and reports the boxes to the main process.
(function () {
  if (typeof window === 'undefined' || window.__xhTouchRelay) return;
  if (typeof ipcRenderer === 'undefined' || typeof process === 'undefined' || !process.versions || !process.versions.electron) return;
  window.__xhTouchRelay = true;
  var catchActive = false;
  var activeBoxes = [];
  var activeRelayTouch = false; // 当前页面是否由中继按下了一根触摸手指
  var activeRelayMouse = false; // 当前是否有经中继下发的鼠标键仍按住
  var lastRelayTouchDownAt = 0;
  var lastRelayTouchEndAt = 0;
  var lastRelayMouseEndAt = 0;
  var shieldLogAt = 0;

  function shieldLog(msg) {
    var now = Date.now();
    if (now - shieldLogAt < 1500) return;
    shieldLogAt = now;
    try { console.log('[touch-shield] ' + msg); } catch (_) {}
  }

  function blockEv(e) {
    try { e.preventDefault(); } catch (_) {}
    try { e.stopImmediatePropagation(); } catch (_) {}
  }

  // 捕获阶段护盾：在 window 冒泡的原版 pointer_fsm 监听器之前运行。
  // 目标：一根手指只产生一条触摸流；鼠标和触摸绝不互相把对方当成“左键鼠标按下”而触发 cancelPointer 或 mouseHold 看门狗。
  function installShield() {
    if (window.__xhTouchShieldInstalled) return;
    window.__xhTouchShieldInstalled = true;
    var blockedNativePids = [];
    function markBlockedPid(id) {
      if (blockedNativePids.indexOf(id) >= 0) return;
      blockedNativePids.push(id);
      if (blockedNativePids.length > 32) blockedNativePids.shift();
    }
    var pTypes = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'];
    var pHandler = function (e) {
      if (window.__xhRelayInDispatch) return;
      if (e.pointerType !== 'touch') return;
      if (e.type !== 'pointerdown' && blockedNativePids.indexOf(e.pointerId) >= 0) {
        if (e.type === 'pointerup' || e.type === 'pointercancel') {
          var idx = blockedNativePids.indexOf(e.pointerId);
          if (idx >= 0) blockedNativePids.splice(idx, 1);
        }
        blockEv(e);
        return;
      }
      var coveredByCatcher = false;
      try { if (e.type === 'pointerdown') coveredByCatcher = inBoxes(Number(e.clientX), Number(e.clientY)); } catch (_) {}
      if (activeRelayTouch || Date.now() - lastRelayTouchDownAt < 120 || coveredByCatcher) {
        markBlockedPid(e.pointerId);
        shieldLog('drop duplicate/catcher-covered native touch ' + e.type);
        blockEv(e);
      }
    };
    for (var i = 0; i < pTypes.length; i++) {
      try { window.addEventListener(pTypes[i], pHandler, true); } catch (_) {}
    }
    var mTypes = ['mousedown', 'mousemove', 'mouseup', 'dblclick'];
    var mHandler = function (e) {
      if (window.__xhRelayInDispatch) return;
      var now = Date.now();
      var fromTouch = !!(e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents);
      if (fromTouch) {
        shieldLog('drop native touch-compat mouse ' + e.type);
        blockEv(e);
        return;
      }
      if (activeRelayTouch || now - lastRelayTouchEndAt < 300) {
        shieldLog('drop mouse crosstalk ' + e.type + ' near touch gesture');
        blockEv(e);
        return;
      }
      if (activeRelayMouse || (e.type === 'mouseup' && now - lastRelayMouseEndAt < 60)) {
        shieldLog('drop duplicate native mouse ' + e.type + ' during relay mouse drag');
        blockEv(e);
      }
    };
    for (var j = 0; j < mTypes.length; j++) {
      try { window.addEventListener(mTypes[j], mHandler, true); } catch (_) {}
    }
  }

  function inBoxes(x, y) {
    for (var i = 0; i < activeBoxes.length; i++) {
      var b = activeBoxes[i];
      if (x >= b.x - 1 && x <= b.x + b.w + 1 && y >= b.y - 1 && y <= b.y + b.h + 1) return true;
    }
    return false;
  }

  function dispatchRelay(ev) {
    if (!ev || typeof ev !== 'object') return;
    var x = Number(ev.x), y = Number(ev.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (ev.kind === 'cancelall') {
      // 只取消中继自己接管的触摸，不调用全局 cancelPointer（避免误杀直达主窗口的手势）
      if (activeRelayTouch) {
        activeRelayTouch = false;
        try {
          eventTarget().dispatchEvent(new PointerEvent('pointercancel', {
            pointerId: Number(ev.pointerId) || 7001, pointerType: 'touch', isPrimary: true,
            button: 0, buttons: 0, bubbles: true, cancelable: true, composed: true, view: window
          }));
        } catch (_) {}
      }
      return;
    }
    if (ev.kind === 'wheel') {
      try {
        window.dispatchEvent(new WheelEvent('wheel', {
          deltaY: Number(ev.deltaY) || 0, deltaX: Number(ev.deltaX) || 0, deltaMode: 0,
          clientX: x, clientY: y,
          ctrlKey: !!ev.ctrlKey, shiftKey: !!ev.shiftKey, altKey: !!ev.altKey, metaKey: !!ev.metaKey,
          bubbles: true, cancelable: true, view: window
        }));
      } catch (_) {}
      return;
    }
    if (ev.kind === 'touch') {
      var type = ev.phase === 'down' ? 'pointerdown' : ev.phase === 'move' ? 'pointermove' : ev.phase === 'up' ? 'pointerup' : ev.phase === 'cancel' ? 'pointercancel' : '';
      if (!type) return;
      var up = ev.phase === 'up' || ev.phase === 'cancel';
      var tNow = Date.now();
      if (ev.phase === 'down') { activeRelayTouch = true; lastRelayTouchDownAt = tNow; }
      else if (up) { activeRelayTouch = false; lastRelayTouchEndAt = tNow; }
      try {
        window.__xhRelayInDispatch = true;
        eventTarget().dispatchEvent(new PointerEvent(type, {
          pointerId: ev.pointerId == null ? 7001 : ev.pointerId,
          pointerType: 'touch',
          isPrimary: true,
          clientX: x, clientY: y,
          button: ev.phase === 'move' ? -1 : 0,
          buttons: up ? 0 : 1,
          pressure: up ? 0 : (ev.pressure != null ? Number(ev.pressure) : 0.5),
          width: Number(ev.width) || 1, height: Number(ev.height) || 1,
          bubbles: true, cancelable: true, composed: true, view: window
        }));
      } catch (_) {} finally {
        window.__xhRelayInDispatch = false;
      }
      return;
    }
    if (ev.kind === 'mouse') {
      if (activeRelayTouch) return; // 触摸手指还没抬起时，鼠标事件一律视为系统合成串扰丢弃
      var mt = ev.phase === 'down' ? 'mousedown' : ev.phase === 'move' ? 'mousemove' : ev.phase === 'up' ? 'mouseup' : ev.phase === 'dblclick' ? 'dblclick' : '';
      if (!mt) return;
      if (ev.phase === 'down') activeRelayMouse = true;
      else if (ev.phase === 'up') {
        if (!(ev.buttons | 0)) { activeRelayMouse = false; lastRelayMouseEndAt = Date.now(); }
      }
      try {
        window.__xhRelayInDispatch = true;
        eventTarget().dispatchEvent(new MouseEvent(mt, {
          clientX: x, clientY: y,
          button: ev.button | 0,
          buttons: ev.buttons | 0,
          detail: ev.phase === 'dblclick' ? 2 : (ev.detail | 0),
          shiftKey: !!ev.shiftKey, ctrlKey: !!ev.ctrlKey, altKey: !!ev.altKey, metaKey: !!ev.metaKey,
          bubbles: true, cancelable: true, view: window
        }));
      } catch (_) {} finally {
        window.__xhRelayInDispatch = false;
      }
    }
  }
  installShield();
  ipcRenderer.on('xh-relay-pointer', function (_e, ev) { dispatchRelay(ev); });
  ipcRenderer.on('xh-catch-active', function (_e, v) { catchActive = !!v; });

  // 鼠标在 TouchCatcher 内按下后主窗口会变非穿透，后续移出小框的原生 mouseup 直接落在主窗口，
  // 这里仅通知主进程清掉本地残留的鼠标按键记录（不补发 mouseup，页面已经收到原生 mouseup）。
  window.addEventListener('mouseup', function () {
    if (window.__xhRelayInDispatch) return;
    try { ipcRenderer.send('xh-catch-mouse-released'); } catch (_) {}
  }, true);

  // 派发到主画布（带 bubbles）而非 window：这样 window 上的捕获监听能在原程序 window 冒泡监听之前运行。
  function eventTarget() {
    try {
      var cv = (typeof canvas !== 'undefined' && canvas) ? canvas : document.getElementById('c');
      if (cv && typeof cv.dispatchEvent === 'function') return cv;
    } catch (_) {}
    return window;
  }

  // 触控区贴合画布上的真实像素轮廓，避免大矩形里透明的一圈挡住后面的窗口
  var CELL = 8;          // 轮廓网格边长（CSS px，按全局屏幕网格对齐，减少边缘抖动）
  var ALPHA_MIN = 48;    // 像素 alpha 阈值（原程序 paintedHit 用 60）
  var PAD = 3;           // 轮廓外扩余量，方便点到边缘（原来外扩 16px 以上）
  var MAX_BOXES = 220;

  function mainCanvas() {
    try {
      if (typeof canvas !== 'undefined' && canvas && typeof canvas.getContext === 'function') return canvas;
    } catch (_) {}
    try { return document.getElementById('c'); } catch (_) { return null; }
  }

  function guardsOk() {
    if (typeof World === 'undefined' || typeof Pet === 'undefined') return false;
    if (typeof ready === 'undefined' || !ready) return false;
    if (typeof World.off === 'function' && World.off()) return false;
    if (World.hidden || World.noTouch || World.pointerBlocked) return false;
    if (typeof EnvPolicy !== 'undefined' && typeof EnvPolicy.inputBlocked === 'function' && EnvPolicy.inputBlocked()) return false;
    // 嘿咻触摸手势按住期间即使弹出了菜单也保持 TouchCatcher 不隐藏，避免收起时补发 cancel 打断手势
    try { if (typeof window.__xhHxGestureGuard === 'function' && window.__xhHxGestureGuard()) return true; } catch (_) {}
    try { if (typeof window.__xhSlingTouchGuard === 'function' && window.__xhSlingTouchGuard()) return true; } catch (_) {}
    if (typeof menuOpen !== 'undefined' && menuOpen) return false;
    return true;
  }

  function pushRect(out, x, y, w, h, pad) {
    if (![x, y, w, h].every(Number.isFinite) || w < 2 || h < 2) return;
    if (out.length >= MAX_BOXES) return;
    var p = pad || 0;
    var W = (typeof World !== 'undefined' && World.W) || window.innerWidth || 99999;
    var H = (typeof World !== 'undefined' && World.H) || window.innerHeight || 99999;
    var x1 = Math.max(0, Math.round(x - p)), y1 = Math.max(0, Math.round(y - p));
    var x2 = Math.min(W, Math.round(x + w + p)), y2 = Math.min(H, Math.round(y + h + p));
    if (x2 - x1 >= 2 && y2 - y1 >= 2) out.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
  }

  // 只作为“去哪里扫描 alpha”的搜索范围，不会直接整块变成触控区
  function searchBounds() {
    var bounds = [];
    var addB = function (x, y, w, h) {
      if (![x, y, w, h].every(Number.isFinite) || w < 6 || h < 6) return;
      if (w > 1100 || h > 1100) return;
      bounds.push({ x: x, y: y, w: w, h: h });
    };
    var scale = (typeof Heixiu !== 'undefined' && typeof Heixiu.bodyScale === 'function') ? (Heixiu.bodyScale() || 1) : 1;
    var compactOn = typeof Compact !== 'undefined' && typeof Compact.active === 'function' && Compact.active();
    if (compactOn) {
      try {
        if (Compact.job) {
          addB(Pet.x - 160 * scale, Pet.y - 250 * scale, 320 * scale, 300 * scale);
        } else if (typeof Compact.ballCenter === 'function') {
          var c = Compact.ballCenter();
          if (c && Number.isFinite(c.x) && Number.isFinite(c.y)) {
            var cr = 64 * scale;
            addB(c.x - cr, c.y - cr, cr * 2, cr * 2);
          }
        }
      } catch (_) {}
    } else if (!Pet.hidden && Pet.state !== 'hole') {
      try {
        var b = (typeof visBox === 'function') ? visBox() : null;
        if (b) addB(b.x - 16, b.y - 16, b.w + 32, b.h + 32);
      } catch (_) {}
    }
    try {
      if (typeof Heixiu !== 'undefined' && Array.isArray(Heixiu.list) && typeof Heixiu.hitRadius === 'function') {
        for (var hi = 0; hi < Heixiu.list.length; hi++) {
          var h = Heixiu.list[hi];
          if (!h || h.st === 'depart' || h.st === 'hxvin' || h.bj || (h.head && !h.manualHead) || (h.st === 'fly' && h.waitFly > 0)) continue;
          var cx = h.x, cy = h.y;
          if (h.ew && typeof EdgeWalk !== 'undefined' && typeof EdgeWalk.hxCenter === 'function') {
            var hc = EdgeWalk.hxCenter(h);
            if (hc) { cx = hc[0]; cy = hc[1]; }
          } else if (h.st === 'held') {
            if (h.visX != null) cx = h.visX;
            if (h.visY != null) cy = h.visY;
          }
          var hr = Heixiu.hitRadius(h);
          if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(hr) || hr <= 0 || hr > 220) continue;
          var rr = hr * 2 + 30;
          addB(cx - rr, cy - rr * 1.6, rr * 2, rr * 2.6);
        }
      }
    } catch (_) {}
    return bounds;
  }

  function mergeBounds(list) {
    var out = list.slice();
    var changed = true;
    while (changed && out.length > 1) {
      changed = false;
      for (var i = 0; i < out.length && !changed; i++) {
        for (var j = i + 1; j < out.length; j++) {
          var a = out[i], b = out[j];
          if (a.x <= b.x + b.w + 4 && a.x + a.w + 4 >= b.x && a.y <= b.y + b.h + 4 && a.y + a.h + 4 >= b.y) {
            var x1 = Math.min(a.x, b.x), y1 = Math.min(a.y, b.y);
            var x2 = Math.max(a.x + a.w, b.x + b.w), y2 = Math.max(a.y + a.h, b.y + b.h);
            out[i] = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
            out.splice(j, 1);
            changed = true;
            break;
          }
        }
      }
    }
    return out;
  }

  function scanSilhouette(out) {
    var cv = mainCanvas();
    if (!cv || !cv.width || !cv.height) return false;
    var regions = mergeBounds(searchBounds());
    if (!regions.length) return true;
    regions.sort(function (a, b) { return b.w * b.h - a.w * a.h; });
    regions = regions.slice(0, 6);
    var ctx = cv.getContext('2d');
    var cssW = (typeof World !== 'undefined' && World.W) || window.innerWidth || cv.width;
    var cssH = (typeof World !== 'undefined' && World.H) || window.innerHeight || cv.height;
    var sxScale = cv.width / cssW, syScale = cv.height / cssH;

    for (var r = 0; r < regions.length; r++) {
      var b = regions[r];
      var x0 = Math.max(0, b.x), y0 = Math.max(0, b.y);
      var x1 = Math.min(cssW, b.x + b.w), y1 = Math.min(cssH, b.y + b.h);
      if (x1 - x0 < 4 || y1 - y0 < 4) continue;
      var rx = Math.max(0, Math.floor(x0 * sxScale)), ry = Math.max(0, Math.floor(y0 * syScale));
      var rw = Math.min(cv.width - rx, Math.ceil(x1 * sxScale) - rx);
      var rh = Math.min(cv.height - ry, Math.ceil(y1 * syScale) - ry);
      if (rw <= 0 || rh <= 0) continue;
      var data;
      try { data = ctx.getImageData(rx, ry, rw, rh).data; } catch (_) { return false; }

      var gx0 = Math.floor(x0 / CELL), gx1 = Math.ceil(x1 / CELL);
      var gy0 = Math.floor(y0 / CELL), gy1 = Math.ceil(y1 / CELL);
      var open = {};
      for (var gy = gy0; gy < gy1; gy++) {
        var nextOpen = {};
        var runStart = -1;
        for (var gx = gx0; gx <= gx1; gx++) {
          var occupied = false;
          if (gx < gx1) {
            var pxA = Math.max(rx, Math.floor(gx * CELL * sxScale));
            var pxB = Math.min(rx + rw, Math.ceil((gx + 1) * CELL * sxScale));
            var pyA = Math.max(ry, Math.floor(gy * CELL * syScale));
            var pyB = Math.min(ry + rh, Math.ceil((gy + 1) * CELL * syScale));
            for (var py = pyA; py < pyB && !occupied; py++) {
              var rowOff = (py - ry) * rw;
              for (var px = pxA; px < pxB; px++) {
                if (data[(rowOff + (px - rx)) * 4 + 3] > ALPHA_MIN) { occupied = true; break; }
              }
            }
          }
          if (occupied && runStart < 0) runStart = gx;
          if (!occupied && runStart >= 0) {
            var key = runStart + ':' + gx;
            var prev = open[key];
            if (prev && prev.y + prev.h === gy * CELL) {
              prev.h += CELL;
            } else {
              prev = { x: runStart * CELL, y: gy * CELL, w: (gx - runStart) * CELL, h: CELL };
              out.push(prev);
            }
            nextOpen[key] = prev;
            runStart = -1;
          }
        }
        open = nextOpen;
      }
    }
    if (out.length > MAX_BOXES) {
      out.sort(function (a, b) { return b.w * b.h - a.w * a.h; });
      out.length = MAX_BOXES;
    }
    return true;
  }

  function collectBoxes() {
    var out = [];
    try {
      if (!guardsOk()) return out;
      var rawSil = [];
      var ok = scanSilhouette(rawSil);
      if (ok) {
        for (var i = 0; i < rawSil.length; i++) pushRect(out, rawSil[i].x, rawSil[i].y, rawSil[i].w, rawSil[i].h, PAD);
      } else {
        // 读画布失败时的兜底：缩小外扩范围，宁可稍紧也不能完全点不到小黑
        if (!Pet.hidden && Pet.state !== 'hole') {
          var b = (typeof visBox === 'function') ? visBox() : null;
          if (b) pushRect(out, b.x, b.y, b.w, b.h, 4);
        }
      }
    } catch (_) {}
    // 打字键盘是明确的 UI 面板，保留紧凑面板框（按键间隙也便于点按）
    try {
      if (guardsOk() && typeof TypePad !== 'undefined' && TypePad.kbd && !TypePad.kbd.fly && !TypePad.kbd.popIn && typeof TypePad.box === 'function' && (typeof TypePad.live !== 'function' || TypePad.live())) {
        var k = TypePad.box(TypePad.kbd.x, TypePad.kbd.y);
        if (k) pushRect(out, k.l, k.t, k.w, k.h, 8);
      }
    } catch (_) {}
    // 气泡同样保留自身框
    try {
      if (guardsOk() && typeof Bubble !== 'undefined' && Bubble.sticky) {
        var cands = [Bubble.box && Bubble.box.sticky ? Bubble.box : null, Bubble.dot, Bubble.dotX];
        for (var bi = 0; bi < cands.length; bi++) {
          var bb = cands[bi];
          if (bb && Number.isFinite(bb.x) && Number.isFinite(bb.y) && bb.w > 0 && bb.h > 0) pushRect(out, bb.x, bb.y, bb.w, bb.h, 6);
        }
      }
    } catch (_) {}
    return out;
  }

  // 注意：TouchCatcher 必须常驻在小黑轮廓上，绝不能因主窗口 interactive=true（鼠标悬停）而隐藏！
  // 一旦隐藏，手指触摸会直接落到主窗口并被 Windows 降级成 mousedown（鼠标流），触发物理鼠标键看门狗和抛飞，
  // 同时嘿咻触摸菜单与弹弓松手发射（只认 pointerType='touch'）也会失效。

  var lastKey = '';
  function pushBoxes(force) {
    var boxes = collectBoxes();
    activeBoxes = boxes;
    var key = JSON.stringify(boxes);
    if (!force && key === lastKey) return;
    lastKey = key;
    try { ipcRenderer.send('xh-catch-boxes', boxes); } catch (_) {}
  }
  try { window.__xhTouchPushNow = function () { pushBoxes(true); }; } catch (_) {}
  setInterval(function () { pushBoxes(false); }, 100);
  setTimeout(function () { pushBoxes(true); }, 0);
})();
