// xh-quiet-mode: renderer side of the "stay quiet in a corner" feature.
// The main process decides when to be quiet; this script only applies it:
//   - quiet  -> push an EnvPolicy layer so spontaneous actions and sound stop
//               (uses push/pop so the built-in 「看剧安静模式」 toggle is untouched)
//   - corner -> warp the pet to the chosen screen corner, and back afterwards
(function () {
  if (typeof window === 'undefined' || window.__xhQuietMode) return;
  if (typeof ipcRenderer === 'undefined') return;
  window.__xhQuietMode = true;

  var SRC = 'xh-quiet';
  var EDGE = 90;          // 距离屏幕左右边缘的像素
  var RETRY_MS = 500;
  var RETRY_MAX = 16;     // 最多重试 8 秒

  var applied = false;
  var gotPush = false;   // 已经收到主进程推送后，就不再用启动时拉取的结果覆盖
  var corner = 'right';
  var savedX = null;
  var quietSpotX = null;  // 安静期间我们摆放的位置，用来判断用户是否手动挪走过
  var pending = null;     // { want, tries, timer }
  var tpHooked = false;   // TypePad.paused 当前是否被本模块包装
  var tpPaused = false;   // 当前是否需要 TypePad 暂停自动开敲
  var tpOrigPaused = null;
  var tpHookFn = null;
  var savedHome = undefined; // 进入安静前的 Pet.home，退出安静时恢复，避免改变自发溜达的回位基准

  function tp() { return (typeof TypePad !== 'undefined') ? TypePad : null; }

  function setupTypePadHook() {
    var T = tp();
    if (!T || tpHooked || typeof T.paused !== 'function') return;
    if (!tpOrigPaused) tpOrigPaused = T.paused;
    try {
      tpHookFn = function () {
        if (tpPaused) return true;
        return tpOrigPaused.apply(this, arguments);
      };
      T.paused = tpHookFn;
      tpHooked = true;
    } catch (_) {}
  }

  function restoreTypePadHook() {
    var T = tp();
    try {
      if (T && tpHooked && tpHookFn && T.paused === tpHookFn) T.paused = tpOrigPaused;
    } catch (_) {}
    tpHooked = false;
  }

  // 安静期间：收起挡在小黑身上的键盘，并阻止 15 秒无操作自动掏出键盘（拖动会被键盘 hitKbd 抢走）
  function suppressTypePad() {
    tpPaused = true;
    setupTypePadHook();
    var T = tp();
    if (!T) return;
    try { if (typeof T.clearTypingWant === 'function') T.clearTypingWant(); } catch (_) {}
    try {
      // 手动从菜单主动叫出的演示键盘（含 demoWant 等位阶段）不强行收，用户想玩仍可玩；自动打字/打字意图一律清掉
      if (!T.demo && !T.demoWant && (T.ph !== 'off' || T.kbd) && typeof T.vanishNow === 'function') {
        T.vanishNow('quiet-watch', { pop: false });
        report('TypePad vanishNow on quiet (ph cleared)');
      }
    } catch (e) {
      report('TypePad suppress error: ' + (e && e.message));
    }
  }

  function resumeTypePad() {
    tpPaused = false;
    restoreTypePadHook();
    var T = tp();
    if (!T) return;
    try { if (typeof T.pauseStartIntent === 'function') T.pauseStartIntent(false); } catch (_) {}
  }

  // 安静期间兜底巡检：若自动打字仍在跑（例如 demo 结束后又自动触发），继续保持收键盘状态
  setInterval(function () {
    if (!applied) return;
    try {
      var T = tp();
      if (!T || T.ph === 'off') return;
      if (typeof T.live === 'function' && !T.live() && T.ph !== 'fetch') return;
      if (T.demo || T.demoWant) return;
      if (typeof menuOpen !== 'undefined' && menuOpen) return;
      suppressTypePad();
    } catch (_) {}
  }, 2000);

  function report(msg) {
    try { ipcRenderer.send('xh-patch:log', '[quiet-mode] ' + msg); } catch (_) {}
  }

  function env() { return (typeof EnvPolicy !== 'undefined') ? EnvPolicy : null; }
  function pet() { return (typeof Pet !== 'undefined') ? Pet : null; }

  function pushQuiet(on) {
    var E = env();
    if (!E || typeof E.push !== 'function' || typeof E.pop !== 'function') { report('EnvPolicy push/pop missing'); return; }
    try {
      if (on) E.push(SRC, { quietWatch: true });
      else E.pop(SRC);
      report('EnvPolicy ' + (on ? 'push' : 'pop') + ' quietWatch ok, isQuietWatch=' + (typeof E.isQuietWatch === 'function' ? E.isQuietWatch() : '?'));
    } catch (e) {
      report('EnvPolicy error: ' + (e && e.message));
    }
  }

  // 现在能不能安全地搬动小黑
  function canMove() {
    var P = pet();
    if (!P) return false;
    if (P.hidden) return false;
    if (typeof World !== 'undefined' && World.hidden) return false;
    if (typeof World !== 'undefined' && typeof World.off === 'function' && World.off()) return false;
    if (typeof menuOpen !== 'undefined' && menuOpen) return false;
    // 正在拖拽/按住小黑时绝不搬动位置
    try { if (P.dragging || (P.state === 'drag')) return false; } catch (_) {}
    try { if (typeof down !== 'undefined' && down) return false; } catch (_) {}
    try { if (typeof PointerFsm !== 'undefined' && PointerFsm && (PointerFsm.down || PointerFsm.touchId != null)) return false; } catch (_) {}
    try { if (typeof window.__xhHxTouchMenuState === 'function' && window.__xhHxTouchMenuState()) return false; } catch (_) {}
    try { if (typeof window.__xhSlingTouchState === 'function' && window.__xhSlingTouchState()) return false; } catch (_) {}
    try { if (typeof PetHand !== 'undefined' && typeof PetHand.busy === 'function' && PetHand.busy()) return false; } catch (_) {}
    if (typeof Compact !== 'undefined' && typeof Compact.active === 'function' && Compact.active()) return false;
    if (typeof Compact !== 'undefined' && Compact.job) return false;
    if (typeof PetHand !== 'undefined' && typeof PetHand.protecting === 'function') {
      try { if (PetHand.protecting(P)) return false; } catch (_) {}
    }
    if (typeof ready !== 'undefined' && !ready) return false;
    return true;
  }

  function targetX() {
    if (typeof World === 'undefined' || !Number.isFinite(World.W)) return null;
    return corner === 'left' ? EDGE : World.W - EDGE;
  }

  // 直接落位，不用 P.warp：warp 会把状态设为 'warp'、临时 hidden=true、钻洞落地还主动 react('happy','smile')
  // 并保留旧 placement，既打乱自发状态机又在“安静”里播反应动画。这里清旧 placement、落位并保留 home 基准。
  function hardPlace(P, x) {
    if (savedHome === undefined) savedHome = (typeof P.home === 'number' && isFinite(P.home)) ? P.home : null;
    P.perch = null;
    P.placement = null;
    P.x = x;
    try { P.vx = 0; P.vy = 0; P.thrown = false; P.dragging = false; } catch (_) {}
    var settled = false;
    try { if (typeof P.settleHere === 'function') settled = !!P.settleHere(); } catch (_) {}
    if (!settled) {
      try { if (typeof P.set === 'function') P.set('idle'); } catch (_) {}
    }
    // settleHere 会把 home 改成新 x；恢复原 home 基准（退出安静时也会恢复或按用户新位置处理）
    try { if (savedHome !== null) P.home = savedHome; else P.home = P.x; P.walkTo = P.x; } catch (_) {}
    return true;
  }

  function moveTo(x) {
    var P = pet();
    if (!P || !Number.isFinite(x)) return false;
    try { return hardPlace(P, x); } catch (_) { return false; }
  }

  function clearPending() {
    if (pending && pending.timer) { try { clearTimeout(pending.timer); } catch (_) {} }
    pending = null;
  }

  function step() {
    if (!pending) return;
    var want = pending.want;
    if (!canMove()) {
      // 全屏/隐藏导致 World.off() 时一直等解除后再搬，不消耗重试次数（否则全屏久了还原会丢）
      var worldOff = false;
      try { worldOff = typeof World !== 'undefined' && typeof World.off === 'function' && World.off(); } catch (_) {}
      if (worldOff) {
        pending.timer = setTimeout(step, 1000);
        return;
      }
      pending.tries++;
      if (pending.tries > RETRY_MAX) { report('move ' + want + ' aborted: canMove still false'); clearPending(); return; }
      pending.timer = setTimeout(step, RETRY_MS);
      return;
    }
    var P = pet();
    if (want === 'enter') {
      if (corner !== 'stay' && savedX === null) {
        savedX = Number.isFinite(P.x) ? P.x : null;
        var tx = targetX();
        report('enter quiet: savedX=' + savedX + ' -> targetX=' + tx + ' (Pet.x=' + P.x + ')');
        if (tx !== null) { moveTo(tx); quietSpotX = tx; }
      } else {
        quietSpotX = Number.isFinite(P.x) ? P.x : null;
        report('enter quiet: corner=' + corner + ' savedX=' + savedX + ' (no move needed)');
      }
    } else if (want === 'leave') {
      // 若用户在安静期间自己把小黑拖到了别处（不在安静落点附近），尊重用户放的位置，不拉回旧位置
      var movedByUser = quietSpotX !== null && Number.isFinite(P.x) && Math.abs(P.x - quietSpotX) > 40;
      if (movedByUser) {
        report('leave quiet: pet was moved by user (x=' + P.x + ', quietSpotX=' + quietSpotX + '), keep new position');
        try { P.home = P.x; } catch (_) {}
      } else {
        report('leave quiet: restore to savedX=' + savedX);
        if (savedX !== null) moveTo(savedX);
      }
      savedX = null;
      quietSpotX = null;
      savedHome = undefined;
    }
    clearPending();
  }

  function schedule(want) {
    clearPending();
    pending = { want: want, tries: 0, timer: null };
    step();
  }

  function apply(state) {
    if (!state || typeof state !== 'object') return;
    var cornerChanged = state.corner && state.corner !== corner;
    if (state.corner) corner = state.corner;
    var on = !!state.quiet;
    if (on === applied) {
      if (on && cornerChanged) schedule('enter');
      return;
    }
    applied = on;
    pushQuiet(on);
    if (on) suppressTypePad(); else resumeTypePad();
    schedule(on ? 'enter' : 'leave');
  }

  report('loaded, Pet=' + (typeof Pet !== 'undefined') + ' EnvPolicy=' + (typeof EnvPolicy !== 'undefined'));
  ipcRenderer.on('xh-quiet:state', function (_e, s) { gotPush = true; apply(s); });

  try {
    var p = ipcRenderer.invoke('xh-quiet:get');
    if (p && typeof p.then === 'function') {
      p.then(function (s) { if (!gotPush) apply(s); }).catch(function () {});
    }
  } catch (_) {}
})();
