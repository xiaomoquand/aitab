// xh-hx-menu: touch-friendly Heixiu menu & drag gesture on touch screens.
//
// Desired touch flow on a Heixiu (touch only; mouse right-click and mouse drag are
// left 100% untouched):
//   1. Finger touches a Heixiu and drags: Heixiu follows the finger, menu does NOT
//      pop immediately on drag recognition. Only when the pointer stays continuously
//      inside a small area (<= SMALL_R around the current dwell anchor) for at least
//      HOLD_MS (1s) -> pop Heixiu's official right-click menu via the real button:2
//      mousedown path, anchored at Heixiu's current (last) position.
//   2. While the finger stays down with the menu open: if the user does a fast drag
//      (leaves EXIT_MENU_R of the menu-open spot or swipes fast) -> close the menu
//      and drag Heixiu along with the finger (direct Heixiu.grab/follow).
//   3. On finger release: if the menu was opened during this gesture, make sure it
//      is open again at Heixiu's final position (kept open if still open, re-opened
//      after Heixiu.drop if it had closed for drag).
//   - A drag that never dwells in one small area for HOLD_MS behaves like a normal
//     move/throw: Heixiu is dropped on release and NO menu pops.
//   - A quick tap (never moved past DRAG_START_R and released before HOLD_MS)
//     replays the original onDown/onUp tap so poke / double-tap recall stays intact.
//
// Why self-managed: original openMenu() calls cancelPointer(), and original onUp()
// returns early whenever menuOpen is true, leaving Heixiu held and down non-null.
// By intercepting touch pointer events in window capture phase and driving Heixiu
// directly via Heixiu.grab/follow/drop, the two never fight.
//
// The protected app archive is not touched.

(function () {
  if (typeof window === 'undefined' || window.__xhHxTouchMenu) return;
  if (typeof ipcRenderer === 'undefined' || typeof process === 'undefined' || !process.versions || !process.versions.electron) return;
  window.__xhHxTouchMenu = true;

  var SMALL_R = 24;          // 小区域停留判定半径（CSS px，以当前停留锚点为圆心）
  var DRAG_START_R = 4;      // 原程序超过 4px 即识别为拖动（超过后嘿咻跟手，但不立即弹菜单）
  var HOLD_MS = 1000;        // 必须在同一片小区域内连续停留满 1s 才弹菜单
  var EXIT_MENU_R = 38;      // 菜单弹出后离开弹出点 38px 切到跟手拖拽
  var FAST_SPEED = 1.2;      // 或近 60ms 内速度 >= 1.2 px/ms 且离开弹出点 > 14px
  var REOPEN_RETRY_MAX = 14; // 等旧菜单关闭时最多重试 14 次（每次 25ms）

  var g = null;              // 当前触摸手势
  var seq = 0;               // 手势代次（新按下即递增，旧定时器凭此自动作废）
  var holdTimer = null;
  var openTimer = null;
  var swallowClickUntil = 0;
  var swallowCtxUntil = 0;

  function nowMs() {
    try { return performance.now(); } catch (_) { return Date.now(); }
  }
  function log(msg) {
    try { ipcRenderer.send('xh-patch:log', '[hx-menu] ' + msg); } catch (_) {}
  }

  function clearTimers() {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (openTimer) { clearTimeout(openTimer); openTimer = null; }
  }

  function isMenuOpen() {
    try { if (typeof menuOpen !== 'undefined' && menuOpen) return true; } catch (_) {}
    try { if (window.Menu2 && typeof window.Menu2.isOpen === 'function' && window.Menu2.isOpen()) return true; } catch (_) {}
    return false;
  }

  function isMenuItemEvent(ev) {
    try {
      var path = ev.composedPath ? ev.composedPath() : [];
      for (var i = 0; i < path.length; i++) {
        var el = path[i];
        if (el && el.classList && (el.classList.contains('it') || el.classList.contains('mk'))) return true;
      }
    } catch (_) {}
    return false;
  }

  function inputBlocked() {
    try { if (typeof World !== 'undefined' && World.pointerBlocked) return true; } catch (_) {}
    try { if (typeof World !== 'undefined' && typeof World.off === 'function' && World.off()) return true; } catch (_) {}
    try { if (typeof EnvPolicy !== 'undefined' && typeof EnvPolicy.inputBlocked === 'function' && EnvPolicy.inputBlocked()) return true; } catch (_) {}
    try { if (typeof window.__xhFsPauseState === 'function' && window.__xhFsPauseState()) return true; } catch (_) {}
    return false;
  }

  function resolveHx(s) {
    try {
      if (typeof Heixiu === 'undefined' || !Array.isArray(Heixiu.list)) return null;
      if (s.hx && Heixiu.list.indexOf(s.hx) !== -1) return s.hx;
      for (var i = 0; i < Heixiu.list.length; i++) {
        if (Heixiu.list[i] && Heixiu.list[i].uid === s.uid) { s.hx = Heixiu.list[i]; return s.hx; }
      }
    } catch (_) {}
    return null;
  }

  // hitAt 的视觉中心公式：x, y - bobOf - hitRadius * 0.8
  function hxAnchor(hx) {
    var r = 18;
    try { if (typeof Heixiu.hitRadius === 'function') r = Heixiu.hitRadius(hx) || r; } catch (_) {}
    var x = hx.x, y = hx.y;
    // 优先取渲染位置 visX/visY（拖拽跟手及刚 drop 时最贴近嘿咻实际所在位置）
    if (typeof hx.visX === 'number' && isFinite(hx.visX)) x = hx.visX;
    if (typeof hx.visY === 'number' && isFinite(hx.visY)) y = hx.visY;
    if (hx.ew && typeof EdgeWalk !== 'undefined' && typeof EdgeWalk.hxCenter === 'function') {
      try { var c = EdgeWalk.hxCenter(hx); if (c) return { x: c[0], y: c[1] }; } catch (_) {}
    }
    var bob = 0;
    try { if (typeof Heixiu.bobOf === 'function') bob = Heixiu.bobOf(hx) || 0; } catch (_) {}
    return { x: x, y: y - bob - r * 0.8 };
  }

  // 找一个 right-mousedown 落在目标嘿咻身上的点（优先精确命中该 uid）
  function findAnchorForHx(hx) {
    var base = hxAnchor(hx);
    var offs = [[0, 0], [0, -4], [0, 4], [-5, 0], [5, 0], [0, -10], [0, 10], [-8, 0], [8, 0]];
    for (var i = 0; i < offs.length; i++) {
      var x = base.x + offs[i][0], y = base.y + offs[i][1];
      try {
        var hit = Heixiu.hitAt(x, y, true);
        if (hit && hit.uid === hx.uid) return { x: x, y: y };
      } catch (_) {}
    }
    return base;
  }

  // 用官方右键通道开嘿咻菜单：pointer_fsm 的 button===2 分支会做 hitAt 并调内部 openMenu('heixiu', hx)
  function dispatchRightMenu(x, y) {
    window.dispatchEvent(new MouseEvent('mousedown', {
      clientX: Math.round(x * 10) / 10, clientY: Math.round(y * 10) / 10,
      button: 2, buttons: 2, detail: 1,
      bubbles: true, cancelable: true, composed: true, view: window
    }));
  }

  function requestOpenMenu(s, retry) {
    var attempt = retry || 0;
    // 手势代次没变才允许继续（新的触摸按下会递增 seq 作废旧的开菜单请求）
    if (attempt === 0) {
      var mySeq = s.id;
      s._openGen = mySeq;
    }
    var expectedId = s.id;
    try {
      var hx = resolveHx(s);
      if (!hx || inputBlocked()) return;
      if (isMenuOpen()) {
        if (attempt === 0) {
          try { ipcRenderer.send('menu-close'); } catch (_) {}
        }
        if (attempt < REOPEN_RETRY_MAX) {
          openTimer = setTimeout(function () {
            // 手势中允许更新期望 id 检查：若新手势已开始则 s.id !== seq 时取消（松手重开场景 s.id 仍为当次 seq）
            if (expectedId !== seq) return;
            requestOpenMenu(s, attempt + 1);
          }, 25);
        }
        return;
      }
      // 刚收到 menu-state false 时主进程 activeMenu 刚清理，稍等 20ms 再发右键最稳
      openTimer = setTimeout(function () {
        if (expectedId !== seq) return;
        try {
          var cur = resolveHx(s);
          if (!cur || inputBlocked() || isMenuOpen()) {
            if (isMenuOpen() && attempt < REOPEN_RETRY_MAX) requestOpenMenu(s, attempt + 1);
            return;
          }
          var pt = findAnchorForHx(cur);
          s.lastOpenDispatchAt = nowMs();
          setAppInteractive(true);
          dispatchRightMenu(pt.x, pt.y);
          log('open menu uid=' + cur.uid + ' at hx pos ' + Math.round(pt.x) + ',' + Math.round(pt.y) + (s.phase === 'dragging' || s.afterUp ? ' (reopen)' : ''));
        } catch (e) {
          log('open error: ' + (e && e.message));
        }
      }, 20);
    } catch (e) {
      log('requestOpen error: ' + (e && e.message));
    }
  }

  // 同步 app.js 顶层 cursor 与官方 setInteractive/refreshPointerHit（均为 app.js 顶层声明）：
  // 官方 setInteractive(true) 会把 interactive 置真，从而激活 app.js 自身的 250ms 'hit' 心跳定时器；
  // 仅靠手动发 hit(true) 会在手指停住 1s 时断心跳，触发主进程 'no heartbeat from page ... release desktop'。
  function syncAppCursor(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    try { if (typeof cursor !== 'undefined' && cursor) { cursor.x = x; cursor.y = y; } } catch (_) {}
  }
  function setAppInteractive(on) {
    try { if (typeof setInteractive === 'function') { setInteractive(!!on); return true; } } catch (_) {}
    try { if (typeof window.setInteractive === 'function') { window.setInteractive(!!on); return true; } } catch (_) {}
    return false;
  }
  function refreshAppInteractive() {
    try { if (typeof refreshPointerHit === 'function') { refreshPointerHit(nowMs() / 1000, true); return; } } catch (_) {}
    try { if (typeof window.refreshPointerHit === 'function') { window.refreshPointerHit(nowMs() / 1000, true); return; } } catch (_) {}
    setAppInteractive(false);
    try { ipcRenderer.send('hit', false); } catch (_) {}
  }

  function keepInteractive(s, force) {
    if (!s) return;
    var t = nowMs();
    if (!force && t - (s.lastHitAt || 0) < 200) return;
    s.lastHitAt = t;
    syncAppCursor(s.lastX, s.lastY);
    if (!setAppInteractive(true)) {
      try { ipcRenderer.send('hit', true); } catch (_) {}
    }
  }

  function grabAndFollow(s, x, y) {
    try {
      if (typeof Heixiu === 'undefined') return false;
      var hx = resolveHx(s);
      if (!hx) return false;
      if (hx.st !== 'held' || !hx.held) {
        if (typeof Heixiu.grab !== 'function') return false;
        // 首次抓起点与原版一致用按下点（随后 follow 到当前点），菜单后重抓用当前点避免跳变
        var gx = !s.everGrabbed ? s.startX : x, gy = !s.everGrabbed ? s.startY : y;
        if (!Heixiu.grab(hx, gx, gy)) return false;
        s.grabbing = true;
      }
      s.everGrabbed = true;
      s.grabbing = true;
      if (typeof Heixiu.follow === 'function') Heixiu.follow(hx, x, y);
      return true;
    } catch (_) { return false; }
  }

  // cancel=true 用于“弹菜单前放下”和“松手重开菜单”：避免原版 placeHold 蓄力满后 commitPlaced
  // 把嘿咻标成 placed（限制 isRoamer/漫游半径等自发行为）或带残余速度把嘿咻抛飞远离菜单。
  function dropHx(s, cancel) {
    try {
      if (!s) return;
      var hx = resolveHx(s);
      if (s.everGrabbed && hx && hx.st === 'held' && hx.held && typeof Heixiu.drop === 'function') {
        if (cancel) Heixiu.drop(hx, { cancel: true });
        else Heixiu.drop(hx);
      }
    } catch (_) {}
    s.grabbing = false;
  }

  // 与原版 pointerdown 一致：仅在确有活动中的 touchId/down 时才 cancelPointer。
  // 原版 cancelPointer 会清掉 clickTimer（延迟单击）、_0x2ac291（嘿咻双击召回/合并）和 tap2（宠物双击）。
  function cancelActiveOrigPointer() {
    try {
      var pf = window.PointerFsm;
      if (pf && (pf.down || pf.touchId != null) && typeof window.cancelPointer === 'function') window.cancelPointer();
    } catch (_) {}
  }

  function scheduleHoldTimer(s) {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    var myId = s.id;
    var remain = Math.max(0, HOLD_MS - (nowMs() - s.dwellStart));
    holdTimer = setTimeout(function () {
      holdTimer = null;
      if (!g || g.id !== myId || g.phase !== 'track') return;
      var elapsed = nowMs() - g.dwellStart;
      var dDwell = Math.hypot(g.lastX - g.dwellX, g.lastY - g.dwellY);
      if (dDwell <= SMALL_R && elapsed >= HOLD_MS - 8) {
        enterMenuFromTrack(g);
      } else if (dDwell <= SMALL_R) {
        // 定时器提前触发时补齐剩余时间
        scheduleHoldTimer(g);
      }
      // 若已离开当前小区域，等下一次 pointermove 重置停留锚点
    }, remain + 4);
  }

  function enterMenuFromTrack(s) {
    if (s.phase !== 'track') return;
    clearTimers();
    s.phase = 'menu';
    s.openedMenu = true;
    s.openX = s.lastX;
    s.openY = s.lastY;
    // track 阶段嘿咻可能已被 grab 跟手，先以取消模式放回最后位置（不触发 placeHold 固定摆放），避免菜单期间一直处于 held
    dropHx(s, true);
    cancelActiveOrigPointer();
    keepInteractive(s, true);
    // requestOpenMenu 内部实时用 findAnchorForHx(cur) 取嘿咻最后位置展开菜单
    requestOpenMenu(s, 0);
    log('dwell >=1s in small area -> open menu for uid=' + s.uid);
  }

  function enterDragAfterMenu(s, x, y) {
    clearTimers();
    s.phase = 'dragging';
    s.menuClosedForDrag = true;
    s.lastX = x; s.lastY = y;
    try { ipcRenderer.send('menu-close'); } catch (_) {}
    cancelActiveOrigPointer();
    s.grabbing = grabAndFollow(s, x, y);
    keepInteractive(s, true);
    log('fast drag after menu: close menu & follow uid=' + s.uid);
  }

  function recentSpeed(s, x, y, t) {
    var arr = s.samples;
    for (var i = arr.length - 1; i >= 0; i--) {
      var dt = t - arr[i][0];
      if (dt >= 20) return Math.hypot(x - arr[i][1], y - arr[i][2]) / dt;
      if (t - arr[i][0] > 90) break;
    }
    if (arr.length >= 2) {
      var first = arr[0];
      return Math.hypot(x - first[1], y - first[2]) / Math.max(1, t - first[0]);
    }
    return 0;
  }

  function abortGesture(s, closeMenu) {
    if (!s) return;
    clearTimers();
    if (g === s) g = null;
    dropHx(s, true);
    if (closeMenu && s.openedMenu && isMenuOpen()) {
      try { ipcRenderer.send('menu-close'); } catch (_) {}
    }
    refreshAppInteractive();
    swallowClickUntil = nowMs() + 90;
  }

  // 手势期间让 touch_relay 保持 TouchCatcher 可见，避免 menuOpen=true 触发隐藏与 cancelall 打断手势
  window.__xhHxGestureGuard = function () { return !!g; };
  window.__xhHxTouchMenuState = function () {
    return g ? { phase: g.phase, uid: g.uid, openedMenu: g.openedMenu, pointerId: g.pointerId, lastX: g.lastX, lastY: g.lastY } : null;
  };

  window.addEventListener('pointerdown', function (ev) {
    try {
      if (ev.pointerType !== 'touch') return;
      if (ev.button != null && ev.button !== 0) return;
      if (ev.isPrimary === false) return;
      if (inputBlocked()) return;
      // 弹弓拉弓模式期间交给 sling_touch.js 做松手发射，不走嘿咻拖拽/菜单状态机
      try { if (window.PointerFsm && window.PointerFsm.down && window.PointerFsm.down.what === 'sling') return; } catch (_) {}
      if (typeof Heixiu === 'undefined' || !Array.isArray(Heixiu.list) || !Heixiu.list.length) return;

      // 菜单已打开时点菜单项：完全交给 Menu2 自己处理，不拦截
      if (isMenuOpen() && isMenuItemEvent(ev)) return;

      // 其他悬浮 UI 优先（气泡、Compact 等）
      try { if (typeof Bubble !== 'undefined' && Bubble.hit && Bubble.hit(ev.clientX, ev.clientY)) return; } catch (_) {}
      try { if (typeof Compact !== 'undefined' && Compact.hit && Compact.hit(ev.clientX, ev.clientY)) return; } catch (_) {}

      var hx = null;
      try { hx = Heixiu.hitAt(ev.clientX, ev.clientY, true) || Heixiu.hitAt(ev.clientX, ev.clientY); } catch (_) {}
      if (!hx) return;

      // 同一次主指针重复 down：先清旧手势
      if (g) abortGesture(g, false);

      ev.preventDefault();
      ev.stopImmediatePropagation();
      cancelActiveOrigPointer();
      try { if (window.PointerFsm && window.PointerFsm.touchId != null) window.PointerFsm.touchId = null; } catch (_) {}

      clearTimers();
      seq++;
      var t = nowMs();
      g = {
        id: seq,
        pointerId: ev.pointerId,
        realTouch: ev.isTrusted !== false && ev.pointerId !== 7001,
        hx: hx,
        uid: hx.uid,
        startX: ev.clientX, startY: ev.clientY,
        lastX: ev.clientX, lastY: ev.clientY,
        dwellX: ev.clientX, dwellY: ev.clientY, dwellStart: t,
        startT: t, lastEventT: t,
        samples: [[t, ev.clientX, ev.clientY]],
        phase: 'track',
        moved: false,
        grabbing: false,
        everGrabbed: false,
        openedMenu: false,
        lastHitAt: 0,
        lastOpenDispatchAt: 0
      };

      // 若之前已有菜单开着，先收掉，避免旧菜单干扰本次状态机
      if (isMenuOpen()) {
        try { ipcRenderer.send('menu-close'); } catch (_) {}
      }
      keepInteractive(g);
      scheduleHoldTimer(g);
      log('touch down on hx uid=' + hx.uid + ' at ' + Math.round(ev.clientX) + ',' + Math.round(ev.clientY));
    } catch (e) {
      log('down err: ' + (e && e.message));
    }
  }, true);

  window.addEventListener('pointermove', function (ev) {
    if (!g) return;
    if (ev.pointerType && ev.pointerType !== 'touch') return;
    if (ev.pointerId !== g.pointerId) {
      // 中继拦截窗隐藏后，若后续移动改由主窗口原生触摸事件送达，平滑接管 pointerId
      if (!g.realTouch && ev.pointerType === 'touch') {
        g.pointerId = ev.pointerId;
        g.realTouch = true;
      } else return;
    }
    try { ev.preventDefault(); } catch (_) {}
    ev.stopImmediatePropagation();

    var x = ev.clientX, y = ev.clientY, t = nowMs();
    g.lastX = x; g.lastY = y; g.lastEventT = t;
    g.samples.push([t, x, y]);
    if (g.samples.length > 16) g.samples.shift();
    keepInteractive(g);

    if (g.phase === 'track') {
      var distStart = Math.hypot(x - g.startX, y - g.startY);
      if (distStart > DRAG_START_R) {
        // 拖动时嘿咻正常跟手（且抓得起才算拖动位移），但不立即弹菜单
        g.grabbing = grabAndFollow(g, x, y);
        if (g.grabbing && !g.moved) g.moved = true;
      }
      var dDwell = Math.hypot(x - g.dwellX, y - g.dwellY);
      if (dDwell > SMALL_R) {
        // 离开当前小区域：以新位置为圆心重新计 1s 停留
        g.dwellX = x; g.dwellY = y; g.dwellStart = t;
        scheduleHoldTimer(g);
      } else if (t - g.dwellStart >= HOLD_MS - 5) {
        enterMenuFromTrack(g);
      }
    } else if (g.phase === 'menu') {
      var distOpen = Math.hypot(x - g.openX, y - g.openY);
      var speed = recentSpeed(g, x, y, t);
      if (distOpen > EXIT_MENU_R || (distOpen > 14 && speed >= FAST_SPEED)) enterDragAfterMenu(g, x, y);
    } else if (g.phase === 'dragging') {
      grabAndFollow(g, x, y);
      keepInteractive(g);
    }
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
    syncAppCursor(g.lastX, g.lastY);

    if (isCancel) {
      // touch_relay 在中继隐藏时补发的合成 cancel（isTrusted=false）不代表真实手指已抬起：
      // 若之后 2.5s 内没有真实抬起/移动接续，看门狗会兜底清理。
      if (ev.isTrusted === false) {
        g.relayCancelAt = t;
        log('ignore synthetic relay pointercancel');
        return;
      }
      abortGesture(g, true);
      log('pointercancel -> abort cleanly');
      return;
    }

    var s = g;
    g = null;
    clearTimers();
    swallowClickUntil = t + 90;
    swallowCtxUntil = t + 400;

    if (s.phase === 'dragging') {
      if (s.openedMenu) {
        // 快速拖拽导致菜单收起过 -> 以取消模式落回最后位置（不抛飞、不触发固定摆放），松手在最终位置重开菜单
        dropHx(s, true);
        s.afterUp = true;
        keepInteractive(s, true);
        requestOpenMenu(s, 0);
        log('release after menu-drag: drop hx and reopen menu');
      } else {
        // 从未弹出过菜单的纯拖动：保留原版松手 drop（抛掷/堆叠等原生物理语义）
        dropHx(s, false);
        refreshAppInteractive();
        log('release direct drag: drop hx (no menu)');
      }
    } else if (s.phase === 'menu' && s.openedMenu) {
      dropHx(s, false);
      if (!isMenuOpen()) {
        // 刚发过右键请求但 Menu2 异步菜单还没置开：不要重复派发右键导致开关抖动
        if (t - (s.lastOpenDispatchAt || 0) > 300) {
          s.afterUp = true;
          keepInteractive(s, true);
          requestOpenMenu(s, 0);
          log('release: menu was closed unexpectedly -> reopen');
        } else {
          setAppInteractive(true);
          log('release: open request already in flight, wait for menu');
        }
      } else {
        setAppInteractive(true);
        log('release: menu stays open uid=' + s.uid);
      }
    } else {
      // track 阶段松手：先把嘿咻放到最后位置（仅真实拖动过才 drop，未 grab 不触碰状态）
      dropHx(s, false);
      var dDwellEnd = Math.hypot(s.lastX - s.dwellX, s.lastY - s.dwellY);
      if (dDwellEnd <= SMALL_R && t - s.dwellStart >= HOLD_MS - 10) {
        // 松手瞬间刚好满足小区域停留满 1s：菜单按嘿咻最后位置弹出
        s.openedMenu = true;
        s.afterUp = true;
        keepInteractive(s, true);
        requestOpenMenu(s, 0);
        log('release right at 1s dwell: drop hx and open menu at final pos');
      } else if (s.moved) {
        // 一直在拖动、未在小区域连续停留满 1s：普通拖动，松手不弹菜单
        refreshAppInteractive();
        log('release after drag without 1s dwell: drop hx (no menu)');
      } else {
        // 未拖动也未满足 1s 停留的轻点：回放官方 onDown/onUp 保留点按/双击召回手感
        try {
          if (window.PointerFsm && typeof window.PointerFsm.onDown === 'function' && typeof window.PointerFsm.onUp === 'function') {
            window.PointerFsm.onDown({ clientX: s.startX, clientY: s.startY, button: 0, buttons: 1, isTrusted: false }, true);
            window.PointerFsm.onUp({ clientX: s.lastX, clientY: s.lastY, button: 0, buttons: 0, isTrusted: false });
            log('quick tap replayed official onDown/onUp');
          }
        } catch (e) {
          log('tap replay err: ' + (e && e.message));
        }
        refreshAppInteractive();
      }
    }
  }

  window.addEventListener('pointerup', function (ev) { onFinish(ev, false); }, true);
  window.addEventListener('pointercancel', function (ev) { onFinish(ev, true); }, true);

  // 拦截本次手指按住及松手瞬间由浏览器合成的 click / contextmenu，避免点到 Menu2 背景把刚弹出的菜单关掉
  window.addEventListener('click', function (ev) {
    var t = nowMs();
    if (g || t < swallowClickUntil) {
      try { ev.preventDefault(); } catch (_) {}
      ev.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('contextmenu', function (ev) {
    var t = nowMs();
    if (g || t < swallowCtxUntil) {
      try { ev.preventDefault(); } catch (_) {}
      ev.stopImmediatePropagation();
    }
  }, true);

  // 心跳 + 看门狗：手指静止按住（小区域停留 1s / 菜单按住）期间持续走官方心跳；
  // 超过 15s 完全没收到任何指针事件，或中继 cancel 后 2.5s 无接续，自动安全收尾
  setInterval(function () {
    if (!g) return;
    var t = nowMs();
    keepInteractive(g, true);
    if (g.relayCancelAt && t - g.relayCancelAt > 2500) {
      abortGesture(g, true);
      log('watchdog: cleanup after uncontinued relay cancel');
      return;
    }
    if (t - g.lastEventT > 15000) {
      abortGesture(g, true);
      log('watchdog: cleanup after 15s silent gesture');
    }
  }, 200);
})();
