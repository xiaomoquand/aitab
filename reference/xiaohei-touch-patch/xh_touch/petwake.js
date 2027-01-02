// xh-petwake: 班级 AI 工具箱（aitab）联动桥的渲染端一侧。
//
// 小黑桌宠作为工具箱的桌面桌宠/悬浮球时，需要与工具箱的本地桥 /__petwake/* 通信：
//   - 轮询 /__petwake/state（开发端口 5173，或 Electron 内置服务 5199-5219，自动发现并缓存）
//   - 工具箱「息屏 · 小黑唤醒」进入 armed 时：保持桌宠可见（fs_pause 不再隐藏/暂停），
//     点一下桌宠 -> POST /__petwake/wake，工具箱退出息屏
//   - 任何应用全屏时（wins 快照 fullscreen=true）：保持桌宠可见，
//     点一下桌宠 -> POST /__petwake/raise，把工具箱窗口拉回前台
// 纯渲染端注入脚本，不改 app.asar；由 install.js 在 dom-ready / did-finish-load 注入。
(function () {
  if (typeof window === 'undefined' || window.__xhPetwake) return;
  if (typeof ipcRenderer === 'undefined' || typeof fetch !== 'function') return;
  window.__xhPetwake = true;

  // 桌面版（Electron 内置服务 5199–5219）优先，开发服务器（5173）仅作兜底：
  // 避免开发服务器还在跑时桌宠连到 5173，导致桌面版里的菜单动作 / 气泡指令全部落空。
  var DEV_PORT = 5173;
  var DESKTOP_PORTS = [];
  for (var p = 5199; p <= 5219; p++) DESKTOP_PORTS.push(p);
  var POLL_MS = 700;
  var SCAN_MS = 1500;
  var SCAN_TIMEOUT = 350;
  var CLICK_MAX_MS = 650;
  var CLICK_MAX_MOVE = 8;

  var base = '';
  var bridgeOk = false;
  var armed = false;
  var fullscreen = false;
  var scanning = false;
  var lastScanAt = 0;
  var lastUpgradeAt = 0;
  var lastKeep = null;
  var busy = false;
  var lastLogMsg = '';
  var lastLogAt = 0;

  function log(msg) {
    var now = Date.now();
    if (msg === lastLogMsg && now - lastLogAt < 1500) return;
    lastLogMsg = msg;
    lastLogAt = now;
    try { ipcRenderer.send('xh-patch:log', '[petwake] ' + msg); } catch (_) {}
  }

  function fetchJson(url, ms) {
    return new Promise(function (resolve) {
      var done = false;
      var ctrl = null;
      var timer = 0;
      function finish(v) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        resolve(v);
      }
      try {
        if (typeof AbortController === 'function') {
          ctrl = new AbortController();
          timer = setTimeout(function () {
            try { ctrl.abort(); } catch (_) {}
            finish(null);
          }, ms || 1200);
        }
        fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
          if (!r || !r.ok) { finish(null); return; }
          return r.json().then(function (j) {
            finish(j && typeof j === 'object' ? j : null);
          }).catch(function () { finish(null); });
        }).catch(function () { finish(null); });
      } catch (_) { finish(null); }
    });
  }

  function looksLikeBridge(j) {
    return !!(j && j.ok === true && typeof j.armed === 'boolean' && typeof j.armedTs === 'number');
  }

  function probe(port) {
    return fetchJson('http://127.0.0.1:' + port + '/__petwake/state', SCAN_TIMEOUT).then(function (j) {
      if (looksLikeBridge(j)) return { base: 'http://127.0.0.1:' + port, state: j };
      throw new Error('not-bridge');
    });
  }

  function probeDesktop() {
    var list = DESKTOP_PORTS.map(probe);
    if (typeof Promise.any === 'function') {
      return Promise.any(list).catch(function () { return null; });
    }
    return Promise.all(list.map(function (x) { return x.catch(function () { return null; }); })).then(function (arr) {
      for (var i = 0; i < arr.length; i++) if (arr[i]) return arr[i];
      return null;
    });
  }

  function probeDev() {
    return probe(DEV_PORT).catch(function () { return null; });
  }

  function discover() {
    if (scanning) return Promise.resolve(null);
    if (Date.now() - lastScanAt < SCAN_MS) return Promise.resolve(null);
    scanning = true;
    lastScanAt = Date.now();
    return probeDesktop().then(function (found) {
      if (found) return found;
      return probeDev();
    }).then(function (r) {
      scanning = false;
      return r;
    }, function () {
      scanning = false;
      return null;
    });
  }

  // ---- keep-visible contract with fs_pause.js ----
  // 工具箱在运行（桥可达）或处于息屏 armed 时：全屏应用期间也让桌宠保持可见可点。
  function keepVisible() { return bridgeOk || armed; }
  window.__xhPetwakeKeepVisible = keepVisible;

  // 应用自己的全屏隐藏由 World.showFull（设置「全屏时也显示」）驱动：
  // 桥在时临时强制为 true（只改运行时，不写设置文件），桥断开后还原用户原值。
  var savedShowFull = null;
  function applyShowFull() {
    try {
      if (typeof World === 'undefined' || !World) return;
      if (keepVisible()) {
        if (savedShowFull === null) savedShowFull = !!World.showFull;
        if (!World.showFull) World.showFull = true;
      } else if (savedShowFull !== null) {
        World.showFull = savedShowFull;
        savedShowFull = null;
      }
    } catch (_) {}
  }

  function syncFsPause() {
    applyShowFull();
    var k = keepVisible();
    if (k === lastKeep) return;
    lastKeep = k;
    try { if (typeof window.__xhFsPauseRecheck === 'function') window.__xhFsPauseRecheck(); } catch (_) {}
  }

  function setBridge(v) {
    v = !!v;
    if (bridgeOk === v) return;
    bridgeOk = v;
    if (!v) armed = false;
    syncFsPause();
  }

  function applyState(j) {
    armed = !!(j && j.armed);
    syncFsPause();
  }

  function tick() {
    if (busy) return;
    busy = true;
    var chain;
    if (!base) {
      chain = discover().then(function (found) {
        if (!found) { setBridge(false); return; }
        base = found.base;
        setBridge(true);
        applyState(found.state);
        flushOutbox();
        log('bridge found at ' + base);
      });
    } else {
      chain = fetchJson(base + '/__petwake/state', 1200).then(function (j) {
        if (!looksLikeBridge(j)) {
          setBridge(false);
          base = '';
          log('bridge lost');
          return;
        }
        setBridge(true);
        applyState(j);
        // 当前连着开发桥（5173）时，定期探测桌面版桥；一旦桌面版启动就自动切过去
        if (base.indexOf(':' + DEV_PORT) >= 0 && Date.now() - lastUpgradeAt >= 5000) {
          lastUpgradeAt = Date.now();
          return probeDesktop().then(function (found) {
            if (found && base && base !== found.base) {
              base = found.base;
              setBridge(true);
              applyState(found.state);
              flushOutbox();
              log('bridge upgraded to ' + base);
            }
          });
        }
      });
    }
    chain.catch(function () {}).then(function () { busy = false; applyShowFull(); });
  }

  // ---- pet click -> wake / raise ----
  var outbox = [];

  function sendRaw(path, body) {
    if (!base) return;
    try {
      var opt = { method: 'POST', cache: 'no-store' };
      if (body && typeof body === 'object') {
        opt.headers = { 'Content-Type': 'application/json' };
        opt.body = JSON.stringify(body);
      }
      fetch(base + path, opt).catch(function () {});
    } catch (_) {}
  }

  function post(path, body) {
    if (!base) {
      // 桥还没探测到（刚启动）：先排队，等发现成功后补发
      if (outbox.length < 8) outbox.push([path, body || null]);
      return;
    }
    sendRaw(path, body);
  }

  function flushOutbox() {
    if (!base || !outbox.length) return;
    var list = outbox.splice(0, outbox.length);
    for (var i = 0; i < list.length; i++) sendRaw(list[i][0], list[i][1]);
  }

  // 供同进程其他注入脚本（如 toolbox_menu.js）复用桥地址与排队逻辑
  window.__xhPetwakeSend = function (path, body) {
    post(path, body);
  };

  // 供 pet_control.js 轮询指令队列（桥未发现时返回 null，由调用方下个周期重试）
  window.__xhPetwakeGet = function (path, ms) {
    if (!base) return Promise.resolve(null);
    return fetchJson(base + path, ms || 1500);
  };
  window.__xhPetwakeBridgeOk = function () { return bridgeOk; };
  // 供其他注入脚本拼本地桥地址（如 toolbox_menu.js 加载菜单字体 /__fonts/*）
  window.__xhPetwakeBase = function () { return base; };

  function menusOpen() {
    try { if (typeof menuOpen !== 'undefined' && menuOpen) return true; } catch (_) {}
    try { if (typeof window.__xhHxTouchMenuState === 'function' && window.__xhHxTouchMenuState()) return true; } catch (_) {}
    try { if (typeof window.__xhSlingTouchState === 'function' && window.__xhSlingTouchState()) return true; } catch (_) {}
    return false;
  }

  function handleClick() {
    if (!bridgeOk) return;
    if (armed) {
      post('/__petwake/wake');
      log('click -> wake');
      return;
    }
    if (fullscreen) {
      post('/__petwake/raise');
      log('click -> raise');
    }
  }

  var downAt = 0, downX = 0, downY = 0, downId = null;

  function onDown(e) {
    downAt = 0;
    if (!e) return;
    if (menusOpen()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    downAt = Date.now();
    downX = Number(e.clientX) || 0;
    downY = Number(e.clientY) || 0;
    downId = e.pointerId;
  }

  function onUp(e) {
    if (!downAt || !e) return;
    var t = downAt;
    downAt = 0;
    if (e.pointerId !== downId) return;
    if (menusOpen()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (Date.now() - t > CLICK_MAX_MS) return;
    if (Math.abs((Number(e.clientX) || 0) - downX) > CLICK_MAX_MOVE) return;
    if (Math.abs((Number(e.clientY) || 0) - downY) > CLICK_MAX_MOVE) return;
    handleClick();
  }

  function onCancel() { downAt = 0; }

  try { window.addEventListener('pointerdown', onDown, true); } catch (_) {}
  try { window.addEventListener('pointerup', onUp, true); } catch (_) {}
  try { window.addEventListener('pointercancel', onCancel, true); } catch (_) {}

  // ---- fullscreen state from the app's own `wins` snapshot channel ----
  try {
    ipcRenderer.on('wins', function (_e, p) {
      if (!p || typeof p !== 'object') return;
      var fs = !!p.fullscreen;
      if (fs === fullscreen) return;
      fullscreen = fs;
      syncFsPause();
    });
  } catch (_) {}

  try { setInterval(tick, POLL_MS); } catch (_) {}
  tick();
  log('loaded');
})();
