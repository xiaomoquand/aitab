// xh-touch-catch: drives the native topmost TouchCatcher.exe helper that sits over
// the pet's interactive boxes, receives the first touch/mouse contact even while
// the full-screen Electron overlay is click-through, and relays it to the page.
'use strict';

function create(ctx) {
  const path = ctx.path;
  const fs = ctx.fs || require('fs');
  const cp = ctx.child_process || require('child_process');
  let mainWin = null;
  let helper = null;
  let helperReady = false;
  let outBuf = '';
  let pendingBoxes = [];
  let appliedKey = '';
  let visible = false;
  let destroyed = false;
  let lastLog = 0;
  let popupTimer = null;
  let postGestureTimer = null;

  function schedulePostGestureRefresh() {
    if (postGestureTimer) clearTimeout(postGestureTimer);
    postGestureTimer = setTimeout(() => {
      postGestureTimer = null;
      if (!winAlive() || held.size > 0) return;
      applyBoxes(pendingBoxes, true);
    }, 80);
  }
  // 手势流归一：同一时刻只向页面喂一套自洽事件（纯触摸 pointer 流 或 纯鼠标流）。
  // WinForms 会把一次触屏同时上报成 WM_POINTER* 和 WM_MOUSE*，原程序两套状态机混喂会互相 cancel。
  const NORM_TOUCH_PID = 7001;
  let held = new Set();        // 'touch' 或 'm'+button，只统计实际已下发给页面的按下
  let gestureMode = '';        // '' | 'touch' | 'mouse'
  let primaryTouchOsId = null; // 当前被接管的 OS 触摸 pointerId
  let lastTouchAt = 0;         // 最近一次触摸接触事件时间（屏蔽随后补发的合成鼠标消息）
  let lastPos = { x: 0, y: 0 };
  let touchMoves = 0;
  let lastMouseAt = 0;          // 最近一次鼠标消息时间（用于超时清理鼠标残留状态）
  let mousePoller = null;       // 鼠标按住期间 25ms 全局坐标/物理键轮询，保证移出 TouchCatcher 小框也不断流
  let lastMouseMoveSentAt = 0;
  let lastMouseMoveSentPos = { x: -9999, y: -9999, buttons: -1 };
  let lastLeftDownAt = 0, lastLeftDownX = 0, lastLeftDownY = 0, clickSeq = 0;
  let lastPopupSig = '';
  let currentScale = 1;
  let outQueue = [];
  let lastShowCmd = '';
  let lastLogMsg = '', lastLogAt = 0;
  let physFnsTried = false, physGetKey = null, physGetMetrics = null;

  // 只按“完全相同的消息内容”限流：避免之前全局 1.5s 限流把 helper spawned / show 等关键诊断日志吞掉
  function log() {
    const now = Date.now();
    const args = Array.prototype.slice.call(arguments);
    let msg = '';
    try { msg = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '); } catch (_) { msg = String(args.length); }
    if (msg === lastLogMsg && now - lastLogAt < 1500) return;
    lastLogMsg = msg;
    lastLogAt = now;
    try { console.log.apply(console, ['[touch-catch]'].concat(args)); } catch (_) {}
  }

  // Win32 物理鼠标按键状态（DOM 位掩码：1=左 2=右 4=中，兼容 SM_SWAPBUTTON）。
  // TouchCatcher.exe 的 WM_POINTER(pt=mouse) 把 button 写死成 0、move buttons 写死成 1，必须用真实物理键纠正。
  function physButtonMask() {
    if (typeof ctx.getPhysMouseMask === 'function') {
      try { const v = ctx.getPhysMouseMask(); return Number.isFinite(v) ? (v | 0) : null; } catch (_) { return null; }
    }
    if (!physFnsTried) {
      physFnsTried = true;
      try {
        const koffi = typeof ctx.loadNative === 'function' ? ctx.loadNative() : null;
        if (koffi && typeof koffi.load === 'function') {
          const u32 = koffi.load('user32.dll');
          physGetKey = u32.func('int16_t __stdcall GetAsyncKeyState(int vk)');
          physGetMetrics = u32.func('int __stdcall GetSystemMetrics(int idx)');
        }
      } catch (e) {
        log('phys key probe unavailable:', (e && e.message) || e);
        physGetKey = null;
      }
    }
    if (!physGetKey) return null;
    try {
      const swap = physGetMetrics ? physGetMetrics(23) !== 0 : false;
      const l = (physGetKey(1) & 0x8000) !== 0; // VK_LBUTTON
      const r = (physGetKey(2) & 0x8000) !== 0; // VK_RBUTTON
      const m = (physGetKey(4) & 0x8000) !== 0; // VK_MBUTTON
      let mask = 0;
      if (l) mask |= swap ? 2 : 1;
      if (r) mask |= swap ? 1 : 2;
      if (m) mask |= 4;
      return mask;
    } catch (_) { return null; }
  }

  function heldMaskFromSet() {
    let b = 0;
    if (held.has('m0')) b |= 1;
    if (held.has('m2')) b |= 2;
    if (held.has('m1')) b |= 4;
    return b;
  }

  function keyForBit(bit) { return bit === 1 ? 'm0' : bit === 2 ? 'm2' : 'm1'; }
  function buttonForBit(bit) { return bit === 1 ? 0 : bit === 2 ? 2 : 1; }

  // 返回其他可见自有 BrowserWindow 在“主窗口内容区相对坐标”中的排除矩形（设置窗口/菜单窗口不抢占、也不被整体隐藏拖累触摸）
  function popupExclusions(mb) {
    const out = [];
    try {
      if (ctx.activeMenu) return out; // 原生菜单交给原逻辑
      const wins = typeof ctx.getOwnWindows === 'function' ? ctx.getOwnWindows() : [];
      for (const entry of wins) {
        const w = entry && entry[0];
        if (!w || w === mainWin) continue;
        try {
          if (w.isDestroyed() || typeof w.isVisible !== 'function' || !w.isVisible()) continue;
          const cb = w.getContentBounds();
          if (!cb || cb.width < 4 || cb.height < 4) continue;
          out.push({ x: cb.x, y: cb.y, w: cb.width, h: cb.height });
        } catch (_) {}
      }
    } catch (_) {}
    return out;
  }

  function popupSignature() {
    let s = String(!!ctx.activeMenu);
    try {
      if (mainWin && mainWin.isVisible()) s += ':v'; else s += ':h';
      const wins = typeof ctx.getOwnWindows === 'function' ? ctx.getOwnWindows() : [];
      for (const entry of wins) {
        const w = entry && entry[0];
        if (!w || w === mainWin) continue;
        try {
          if (w.isDestroyed() || typeof w.isVisible !== 'function' || !w.isVisible()) continue;
          const cb = w.getContentBounds();
          s += '|' + [cb.x, cb.y, cb.width, cb.height].join(',');
        } catch (_) {}
      }
    } catch (_) {}
    return s;
  }

  function subtractRects(rects, excls) {
    if (!excls.length) return rects;
    let list = rects.slice();
    for (const ex of excls) {
      const next = [];
      for (const r of list) {
        const x1 = Math.max(r.x, ex.x), y1 = Math.max(r.y, ex.y);
        const x2 = Math.min(r.x + r.w, ex.x + ex.w), y2 = Math.min(r.y + r.h, ex.y + ex.h);
        if (x2 <= x1 || y2 <= y1) { next.push(r); continue; }
        const R = r.x + r.w, B = r.y + r.h;
        if (y1 > r.y) next.push({ x: r.x, y: r.y, w: r.w, h: y1 - r.y });
        if (y2 < B) next.push({ x: r.x, y: y2, w: r.w, h: B - y2 });
        if (x1 > r.x) next.push({ x: r.x, y: y1, w: x1 - r.x, h: y2 - y1 });
        if (x2 < R) next.push({ x: x2, y: y1, w: R - x2, h: y2 - y1 });
      }
      list = next.filter((r) => r.w >= 3 && r.h >= 3);
      if (list.length > 600) { list.sort((a, b) => b.w * b.h - a.w * a.h); list = list.slice(0, 600); }
    }
    return list;
  }

  function winAlive() {
    return !!(mainWin && !mainWin.isDestroyed() && mainWin.webContents && !mainWin.webContents.isDestroyed());
  }

  function sendMain(channel, payload) {
    if (!winAlive()) return;
    try { mainWin.webContents.send(channel, payload); } catch (_) {}
  }

  function helperExe() {
    return path.join(__dirname, 'TouchCatcher.exe');
  }

  function ensureHelper() {
    if (helper && helper.exitCode === null && !helper.killed) return helper;
    helper = null;
    helperReady = false;
    outBuf = '';
    try {
      const child = cp.spawn(helperExe(), [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      helper = child;
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        outBuf += chunk;
        let idx;
        while ((idx = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, idx).trim();
          outBuf = outBuf.slice(idx + 1);
          if (line) onHelperLine(line);
        }
        if (outBuf.length > 65536) outBuf = '';
      });
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (d) => { if (d && d.trim()) log('helper stderr', d.trim().slice(0, 200)); });
      child.on('error', (e) => { log('helper spawn error', String(e && e.message || e)); });
      child.on('exit', (code) => {
        if (helper === child) {
          helper = null; helperReady = false; visible = false;
          resetGesture(false);
          sendMain('xh-catch-active', false);
          log('helper exit', code);
        }
      });
      log('helper spawned', child.pid);
    } catch (e) {
      log('helper spawn failed', String(e && e.message || e));
    }
    return helper;
  }

  function writeHelper(obj) {
    const line = JSON.stringify(obj) + '\n';
    if (!helper || helper.exitCode !== null || helper.killed) {
      if (obj.cmd === 'hide' || obj.cmd === 'top') return;
      ensureHelper();
    }
    if (!helper || !helper.stdin || helper.stdin.destroyed) {
      if (obj.cmd === 'show') { outQueue.push(obj); if (outQueue.length > 4) outQueue = outQueue.slice(-4); }
      return;
    }
    try {
      helper.stdin.write(line);
      if (obj.cmd === 'show') lastShowCmd = line;
    } catch (_) {}
  }

  function onHelperLine(line) {
    let ev;
    try { ev = JSON.parse(line); } catch (_) { return; }
    if (!ev || typeof ev !== 'object') return;
    if (ev.kind === 'ready') {
      helperReady = true;
      const q = outQueue; outQueue = [];
      for (const obj of q) writeHelper(obj);
      if (visible && lastShowCmd) { try { helper.stdin.write(lastShowCmd); } catch (_) {} }
      return;
    }
    if (ev.kind === 'dbg') return;
    if (ev.kind === 'error') { log('helper error', ev.msg); return; }
    if (ev.kind === 'cancelall') { resetGesture(true); return; }
    relayToMain(ev);
  }

  function sendToRenderer(obj) {
    if (!winAlive()) return;
    try { mainWin.webContents.send('xh-relay-pointer', obj); } catch (_) {}
  }

  let lastMouseMods = {};
  const lastDownDetail = { 0: 1, 1: 1, 2: 1 };

  function clearMouseLocal() {
    for (const key of Array.from(held)) if (key.charAt(0) === "m") held.delete(key);
    if (gestureMode === "mouse") gestureMode = "";
    stopMousePoller();
  }

  function stopMousePoller() {
    if (mousePoller) { clearInterval(mousePoller); mousePoller = null; }
  }

  function mousePayload(phase, button, buttons, detail) {
    return Object.assign({
      kind: "mouse", phase: phase, button: button | 0, buttons: buttons | 0,
      detail: detail || 1,
      x: Math.round(lastPos.x * 100) / 100, y: Math.round(lastPos.y * 100) / 100
    }, lastMouseMods);
  }

  function emitMouseMove(pm, force) {
    const now = Date.now();
    const bmask = Number.isFinite(pm) ? pm : heldMaskFromSet();
    if (!force && now - lastMouseMoveSentAt < 16) return;
    if (!force && Math.abs(lastPos.x - lastMouseMoveSentPos.x) < 0.5 && Math.abs(lastPos.y - lastMouseMoveSentPos.y) < 0.5 && bmask === lastMouseMoveSentPos.buttons) return;
    lastMouseMoveSentAt = now;
    lastMouseMoveSentPos = { x: lastPos.x, y: lastPos.y, buttons: bmask };
    sendToRenderer(mousePayload("move", 0, bmask, 0));
  }

  // 按物理键掩码对账：多按的补 down、多留的补 up，绝不重复 down 或漏 up
  function reconcileMouseButtons(pm) {
    for (const bit of [1, 2, 4]) {
      const key = keyForBit(bit), btn = buttonForBit(bit);
      const want = (pm & bit) !== 0, has = held.has(key);
      if (want && !has) {
        held.add(key);
        let detail = 1;
        if (btn === 0) {
          const t = Date.now();
          if (t - lastLeftDownAt < 450 && Math.hypot(lastPos.x - lastLeftDownX, lastPos.y - lastLeftDownY) < 14) detail = 2;
          lastLeftDownAt = t; lastLeftDownX = lastPos.x; lastLeftDownY = lastPos.y;
        }
        lastDownDetail[btn] = detail;
        sendToRenderer(mousePayload("down", btn, pm, detail));
      } else if (!want && has) {
        held.delete(key);
        sendToRenderer(mousePayload("up", btn, pm, 1));
        if (btn === 0 && lastDownDetail[0] === 2) {
          // dblclick 紧跟第二次 up 之后，顺序对齐浏览器 down/up/dblclick
          sendToRenderer(mousePayload("dblclick", 0, 0, 2));
        }
      }
    }
    gestureMode = held.size ? "mouse" : "";
  }

  function ensureMousePoller() {
    if (mousePoller) return;
    mousePoller = setInterval(() => {
      if (!winAlive() || gestureMode === "touch") { stopMousePoller(); return; }
      try {
        const sp = ctx.screen.getCursorScreenPoint();
        const mb = mainWin.getContentBounds();
        lastPos = { x: sp.x - mb.x, y: sp.y - mb.y };
      } catch (_) {}
      const pm = physButtonMask();
      if (pm !== null) {
        reconcileMouseButtons(pm);
        if (pm !== 0 || held.size > 0) emitMouseMove(pm, false);
        else { stopMousePoller(); schedulePostGestureRefresh(); }
      } else {
        emitMouseMove(heldMaskFromSet(), false);
        if (held.size === 0) stopMousePoller();
      }
    }, 25);
    try { if (mousePoller.unref) mousePoller.unref(); } catch (_) {}
  }

  function resetGesture(sendCancel) {
    stopMousePoller();
    const out = [];
    const lx = lastPos.x, ly = lastPos.y;
    if (sendCancel && gestureMode === "touch") {
      out.push({ kind: "touch", phase: "cancel", pointerId: NORM_TOUCH_PID, isPrimary: true,
        x: lx, y: ly, button: 0, buttons: 0, detail: 1, pressure: 0 });
      lastTouchAt = Date.now();
    }
    // 鼠标按下后若 TouchCatcher 隐藏（如菜单打开），绝不能补发合成 mouseup 把拖拽立刻放下；
    // 后续原生 mousemove/mouseup 或主窗口原生状态机继续接管。
    held.clear();
    gestureMode = "";
    primaryTouchOsId = null;
    for (const o of out) sendToRenderer(o);
  }

  function clearStaleMouseHeld() {
    clearMouseLocal();
  }

  function forwardNormalized(ev) {
    const now = Date.now();
    if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) lastPos = { x: ev.x, y: ev.y };

    if (ev.kind === "touch") {
      lastTouchAt = now;
      const osId = Number(ev.pointerId);
      const phase = ev.phase;
      if (phase === "down") {
        // 物理鼠标左/右键确实正按着时不切触摸；若物理键已松开（鼠标在别处抬起残留了本地状态），直接清残留让触摸通过
        const pm = physButtonMask();
        if (pm !== null) {
          clearMouseLocal();
        } else if (gestureMode === "mouse" || held.size > 0) {
          if (now - lastMouseAt > 200) clearMouseLocal();
          else return;
        }
        if (gestureMode === "touch") return; // 同指重复 down 或额外手指：忽略，避免原程序 cancelPointer
        gestureMode = "touch";
        primaryTouchOsId = osId;
        touchMoves = 0;
        held.add("touch");
        try { console.log("[touch-catch] relay touch down at " + Math.round(ev.x) + "," + Math.round(ev.y)); } catch (_) {}
        sendToRenderer(Object.assign({}, ev, {
          phase: "down", pointerId: NORM_TOUCH_PID, isPrimary: true, button: 0, buttons: 1, detail: 1
        }));
      } else if (phase === "move") {
        if (gestureMode !== "touch" || osId !== primaryTouchOsId) return;
        touchMoves++;
        sendToRenderer(Object.assign({}, ev, {
          phase: "move", pointerId: NORM_TOUCH_PID, isPrimary: true, buttons: 1
        }));
      } else { // up / cancel
        if (gestureMode !== "touch" || osId !== primaryTouchOsId) return;
        gestureMode = "";
        primaryTouchOsId = null;
        held.delete("touch");
        try { console.log("[touch-catch] relay touch " + (phase === "cancel" ? "cancel" : "up") + " moves=" + touchMoves); } catch (_) {}
        sendToRenderer(Object.assign({}, ev, {
          phase: phase === "cancel" ? "cancel" : "up",
          pointerId: NORM_TOUCH_PID, isPrimary: true, button: 0, buttons: 0, detail: 1, pressure: 0
        }));
        schedulePostGestureRefresh();
      }
      return;
    }

    if (ev.kind === "mouse") {
      lastMouseAt = now;
      lastMouseMods = {
        shiftKey: !!ev.shiftKey, ctrlKey: !!ev.ctrlKey, altKey: !!ev.altKey, metaKey: !!ev.metaKey
      };
      // 触屏接触期间及抬起后 300ms 内系统补发的鼠标消息一律丢弃
      if (gestureMode === "touch" || now - lastTouchAt < 300) return;

      const pm = physButtonMask();
      if (pm !== null) {
        reconcileMouseButtons(pm);
        if (ev.phase === "move" || held.size > 0) emitMouseMove(pm, true);
        if (pm !== 0 || held.size > 0) ensureMousePoller();
        else { stopMousePoller(); schedulePostGestureRefresh(); }
        return;
      }

      // 兜底（koffi 物理键读取不可用）：按事件更新本地按键集合并轮询跟手
      const btn = ev.button | 0, key = "m" + btn;
      if (ev.phase === "down") {
        if (held.has(key)) return;
        held.add(key); gestureMode = "mouse";
        sendToRenderer(mousePayload("down", btn, heldMaskFromSet(), 1));
        ensureMousePoller();
        return;
      }
      if (ev.phase === "up") {
        if (!held.has(key)) return;
        held.delete(key);
        gestureMode = held.size ? "mouse" : "";
        sendToRenderer(mousePayload("up", btn, heldMaskFromSet(), 1));
        if (held.size === 0) stopMousePoller();
        return;
      }
      if (ev.phase === "move") emitMouseMove(heldMaskFromSet(), true);
      return;
    }

    sendToRenderer(ev);
  }

  function relayToMain(ev) {
    if (!winAlive()) return;
    try {
      let x = Number(ev.x), y = Number(ev.y);
      if (ev.kind !== "cancelall" && (!Number.isFinite(x) || !Number.isFinite(y))) return;
      const mb = mainWin.getContentBounds();
      const s = currentScale || 1;
      // koffi 可用时鼠标位置以全局光标 DIP 为准，保证 TouchCatcher 内/外与轮询坐标完全一致
      if (ev.kind === "mouse" && physButtonMask() !== null && typeof ctx.screen.getCursorScreenPoint === "function") {
        const sp = ctx.screen.getCursorScreenPoint();
        forwardNormalized(Object.assign({}, ev, { x: sp.x - mb.x, y: sp.y - mb.y }));
        return;
      }
      const out = Object.assign({}, ev, { x: x / s - mb.x, y: y / s - mb.y });
      forwardNormalized(out);
    } catch (_) {}
  }

  function hideHelper() {
    const was = visible;
    visible = false;
    appliedKey = '';
    lastShowCmd = '';
    if (helper && helper.exitCode === null) writeHelper({ cmd: 'hide' });
    resetGesture(was);
    if (was) sendMain('xh-catch-active', false);
  }

  function normalize(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    for (const b of list) {
      if (!b || typeof b !== 'object') continue;
      const x = Number(b.x), y = Number(b.y), w = Number(b.w), h = Number(b.h);
      if (![x, y, w, h].every(Number.isFinite) || w < 2 || h < 2) continue;
      if (w > 2000 || h > 2000) continue;
      out.push({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
      if (out.length >= 240) break;
    }
    return out;
  }

  function applyBoxes(raw, forceRefresh) {
    pendingBoxes = normalize(raw);
    if (!winAlive() || destroyed) return;
    if (!pendingBoxes.length || ctx.activeMenu || !mainWin.isVisible()) {
      // 手势按住期间不因瞬时弹窗/空框把手势通道抽掉（抬起后统一刷新）
      if (visible && held.size > 0 && !ctx.activeMenu) return;
      if (visible) log('hide', !pendingBoxes.length ? 'empty' : ctx.activeMenu ? 'menu' : 'main-invisible');
      hideHelper();
      return;
    }
    if (!forceRefresh && visible && held.size > 0) return;
    let mb;
    try { mb = mainWin.getContentBounds(); } catch (_) { return; }
    let rects = [];
    for (const b of pendingBoxes) {
      const r = { x: mb.x + b.x, y: mb.y + b.y, w: b.w, h: b.h };
      const x1 = Math.max(mb.x, r.x);
      const y1 = Math.max(mb.y, r.y);
      const x2 = Math.min(mb.x + mb.width, r.x + r.w);
      const y2 = Math.min(mb.y + mb.height, r.y + r.h);
      if (x2 - x1 < 2 || y2 - y1 < 2) continue;
      rects.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    }
    // 只裁掉与设置窗口/弹窗重叠的部分，不再因设置窗口可见而整体隐藏 TouchCatcher（否则触摸全变成鼠标）
    rects = subtractRects(rects, popupExclusions(mb));
    if (!rects.length) {
      if (visible && held.size > 0) return;
      hideHelper();
      return;
    }
    let ux1 = Infinity, uy1 = Infinity, ux2 = -Infinity, uy2 = -Infinity;
    for (const r of rects) {
      ux1 = Math.min(ux1, r.x); uy1 = Math.min(uy1, r.y);
      ux2 = Math.max(ux2, r.x + r.w); uy2 = Math.max(uy2, r.y + r.h);
    }
    const union = { x: Math.floor(ux1), y: Math.floor(uy1), w: Math.ceil(ux2 - Math.floor(ux1)), h: Math.ceil(uy2 - Math.floor(uy1)) };
    if (union.w < 4 || union.h < 4) { hideHelper(); return; }
    let scale = 1;
    try {
      const d = ctx.screen.getDisplayMatching({ x: union.x, y: union.y, width: union.w, height: union.h });
      scale = (d && d.scaleFactor) || 1;
    } catch (_) {}
    const R = (v) => Math.round(v * scale);
    const px = R(union.x), py = R(union.y);
    const pw = R(union.x + union.w) - px;
    const ph = R(union.y + union.h) - py;
    const prects = rects.map((r) => {
      const x1 = R(r.x), y1 = R(r.y);
      return [x1, y1, R(r.x + r.w) - x1, R(r.y + r.h) - y1];
    });
    const key = [px, py, pw, ph, prects.map((r) => r.join(',')).join(';')].join('|');
    if (key === appliedKey && visible) return;
    appliedKey = key;
    currentScale = scale;
    const wasVisible = visible;
    visible = true;
    writeHelper({ cmd: 'show', x: px, y: py, w: pw, h: ph, rects: prects });
    if (!wasVisible) {
      sendMain('xh-catch-active', true);
      log('show', JSON.stringify({ x: px, y: py, w: pw, h: ph }), 'rects', prects.length, 'scale', scale);
    }
  }

  function tickPopup() {
    if (!popupTimer) {
      popupTimer = setInterval(() => {
        if (!winAlive()) return;
        const sig = popupSignature();
        if (sig !== lastPopupSig) {
          lastPopupSig = sig;
          if (!(visible && held.size > 0)) applyBoxes(pendingBoxes, true);
          return;
        }
        if (!visible && pendingBoxes.length && !(visible && held.size > 0)) {
          applyBoxes(pendingBoxes);
        }
      }, 160);
      try { popupTimer.unref && popupTimer.unref(); } catch (_) {}
    }
  }

  function destroyHelper() {
    stopMousePoller();
    if (helper && helper.exitCode === null) {
      try { helper.stdin.write(JSON.stringify({ cmd: 'quit' }) + '\n'); } catch (_) {}
      try { helper.kill(); } catch (_) {}
    }
    helper = null; helperReady = false; visible = false; appliedKey = ''; lastShowCmd = '';
    resetGesture(false);
  }

  ctx.ipcMain.on('xh-catch-boxes', (e, list) => {
    if (!winAlive() || e.sender !== mainWin.webContents) return;
    applyBoxes(list);
  });

  // 主窗口直接收到原生 mouseup：仅在物理键确已松开时清理本地鼠标记录
  ctx.ipcMain.on('xh-catch-mouse-released', (e) => {
    if (!winAlive() || e.sender !== mainWin.webContents) return;
    if (physButtonMask() === 0) clearStaleMouseHeld();
  });

  function bind(win) {
    if (mainWin === win) return;
    destroyHelper();
    mainWin = win;
    destroyed = false;
    pendingBoxes = [];
    const onHide = () => hideHelper();
    const onFocus = () => { if (visible) writeHelper({ cmd: 'top' }); };
    const onShow = () => { if (pendingBoxes.length) { appliedKey = ''; applyBoxes(pendingBoxes); } };
    try {
      win.on('hide', onHide);
      win.on('minimize', onHide);
      win.on('show', onShow);
      win.on('restore', onShow);
      win.on('focus', onFocus);
      win.on('closed', () => { if (mainWin === win) { mainWin = null; destroyHelper(); } });
    } catch (_) {}
    tickPopup();
    log('bound');
  }

  return { bind, applyBoxes };
}

module.exports = { create };
