// xh-toolbox-menu: 把小黑桌宠的放射右键菜单改造成「班级 AI 工具箱」入口。
//
// 桌宠主进程下发菜单数据（{t:'open', data:{main, subs, ...}}），渲染端 menu2.js 暴露 window.Menu2
// 负责绘制与点击回传（send('menu2-pick', id)）。本脚本在 Menu2 挂载瞬间包裹其 init / onMsg：
//   - 主菜单四项文案改写：找文件→文件、动作→快速识别屏幕、撸猫→快捷计时、变成人→快捷抽号
//   - 去掉原项上的子菜单箭头 / 快捷键 / 双击等提示，并清除禁用态（dis / off）——
//     即使小黑设置里关闭了「找文件」，菜单项也保持彩色可点；拖到屏幕边缘时同样不再变灰
//   - 字体换成主界面同款（HarmonyOS Sans SC + Archivo，经本地桥 /__fonts/* 加载）
//   - 屏蔽这四项原本的功能派发，改为 POST 到工具箱本地桥 /__petwake/action
//     （files / screen / timer / rollcall）；仅「文件」顺手 /__petwake/raise 把工具箱拉回前台，
//     快捷抽号 / 快捷计时 / 快速识别屏幕都在独立浮层里呈现，不打开主窗口
//
// 拦截分三层，确保无论注入时机早晚都能拦住：
//   1. 包裹 Menu2.init 的 opts.send（注入早于 Menu2.init 时生效）；
//   2. 包裹 ipcRenderer.send：menu2.js 点击最终经 ipcRenderer.send('menu2-pick', id) 发往主进程，
//      init 早于注入执行时仍能在这里拦住，原命令不会到达主进程（注入晚于 init 时靠这层）；
//   3. DOM 捕获兜底：若 ipcRenderer.send 不可改写，则在 window 捕获阶段按 composedPath 的
//      [data-id] 拦截点击（菜单渲染在 Shadow DOM 里），阻止原 onclick 并手动关闭菜单。
// 纯渲染端注入脚本，不改 app.asar；由 install.js 在 petwake.js 之后注入（复用其桥地址与排队发送）。
(function () {
  if (typeof window === 'undefined' || window.__xhToolboxMenu) return;
  window.__xhToolboxMenu = true;

  var LABELS = { find: '文件', act: '快速识别屏幕', hand: '快捷计时', morph: '快捷抽号' };
  var ACTIONS = { find: 'files', act: 'screen', hand: 'timer', morph: 'rollcall' };
  // 只有「文件」需要把主界面窗口拉回前台；其余动作由独立浮层呈现，不打开主窗口
  var RAISE_ACTIONS = { files: true };
  var current = null;
  var ipcPatched = false;
  var origIpcSend = null;
  var lastAct = '';
  var lastActAt = 0;
  var styleTries = 0;
  var lastStyleBase = '';

  function log(msg) {
    try {
      if (typeof ipcRenderer !== 'undefined') {
        var fn = origIpcSend || ipcRenderer.send;
        fn.call(ipcRenderer, 'xh-patch:log', '[toolbox-menu] ' + msg);
      }
    } catch (_) {}
  }

  function fallbackSend(action) {
    // petwake.js 还没注入或桥刚启动时的兜底：直接按已知端口列表探测并发送
    var ports = [5173];
    for (var p = 5199; p <= 5219; p++) ports.push(p);
    var i = 0;
    function next() {
      if (i >= ports.length) return;
      var port = ports[i++];
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 450) : 0;
      fetch('http://127.0.0.1:' + port + '/__petwake/action', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: action }),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        if (timer) clearTimeout(timer);
        if (r && r.ok) {
          if (RAISE_ACTIONS[action]) {
            try { fetch('http://127.0.0.1:' + port + '/__petwake/raise', { method: 'POST', cache: 'no-store' }).catch(function () {}); } catch (_) {}
          }
        } else next();
      }).catch(function () {
        if (timer) clearTimeout(timer);
        next();
      });
    }
    next();
  }

  function sendAction(action) {
    var now = Date.now();
    if (action === lastAct && now - lastActAt < 250) return;
    lastAct = action;
    lastActAt = now;
    if (typeof window.__xhPetwakeSend === 'function') {
      try {
        window.__xhPetwakeSend('/__petwake/action', { action: action });
        if (RAISE_ACTIONS[action]) window.__xhPetwakeSend('/__petwake/raise', null);
        log('action ' + action);
        return;
      } catch (_) {}
    }
    fallbackSend(action);
    log('action ' + action + ' (fallback)');
  }

  // 告诉桌宠主进程菜单已关闭（原点击路径由主进程处理 menu2-pick 后收尾；这里只关状态，不派发原命令）
  function notifyMenuClosed() {
    try {
      if (typeof ipcRenderer === 'undefined') return;
      var fn = origIpcSend || ipcRenderer.send;
      fn.call(ipcRenderer, 'menu-close');
    } catch (_) {}
  }

  function patchIpcSend() {
    if (ipcPatched) return true;
    try {
      if (typeof ipcRenderer === 'undefined' || !ipcRenderer || typeof ipcRenderer.send !== 'function') return false;
      var orig = ipcRenderer.send;
      var wrapper = function (ch, id) {
        if (ch === 'menu2-pick' && typeof id === 'string' && ACTIONS[id]) {
          // 屏蔽原本功能：不把 menu2-pick 发给主进程，改走工具箱动作桥
          sendAction(ACTIONS[id]);
          notifyMenuClosed();
          return;
        }
        return orig.apply(this, arguments);
      };
      try { ipcRenderer.send = wrapper; } catch (_) {}
      if (ipcRenderer.send !== wrapper) {
        try {
          Object.defineProperty(ipcRenderer, 'send', { value: wrapper, configurable: true, writable: true });
        } catch (_) {}
      }
      if (ipcRenderer.send === wrapper) {
        ipcPatched = true;
        origIpcSend = orig;
        log('ipc send patched');
        return true;
      }
    } catch (_) {}
    return false;
  }

  // ---------- 主菜单字体：换成主界面同款（HarmonyOS Sans SC + Archivo） ----------
  // 菜单渲染在 #xh-menu2 的 Shadow DOM 里，font-family 由 menu2.css 写死为雅黑；
  // 这里往 shadowRoot 追加一段 <style>，@font-face 指向本地桥 /__fonts/*（带 CORS），
  // 同时给长文案「快速识别屏幕」收一点字号，避免超出贴纸宽度。
  function buildMenuCss(base) {
    var css = '';
    if (base) {
      css += "@font-face{font-family:'Aitab Sans';src:url('" + base + "/__fonts/HarmonyOS_Sans_SC.woff2') format('woff2');font-weight:40 900;font-style:normal;font-display:swap}";
      css += "@font-face{font-family:'Aitab Archivo';src:url('" + base + "/__fonts/Archivo-Variable.woff2') format('woff2');font-weight:100 900;font-style:normal;font-display:swap}";
    }
    css += ".mroot,.mroot .mk .cs,.mroot .mk .chip,.mroot .mk .cs .kc,.mroot .sheet,.mroot .sheet .it,.mroot .sheet .it .kc{font-family:'Aitab Sans','HarmonyOS Sans SC','Aitab Archivo','Archivo','Microsoft YaHei UI','PingFang SC',sans-serif !important}";
    css += ".mroot .mk[data-id='act'] .cs{font-size:calc(29px*var(--s)) !important;letter-spacing:0}";
    css += ".mroot .mk[data-id='hand'] .cs,.mroot .mk[data-id='morph'] .cs{font-size:calc(34px*var(--s)) !important;letter-spacing:0}";
    css += ".mroot .mk[data-id='find'] .cs{font-size:calc(42px*var(--s)) !important}";
    // 需求 5：menu2.js 在任一菜单项成为当前项（hover / 拖到屏幕边缘指针经过）时，
    // 给其余项加 .mk.dim（opacity .62 + grayscale(.35) + scale(.92)），看起来像按钮变灰。
    // 这里覆盖掉 dim 的视觉降级，让所有菜单项始终保持彩色、正常大小（仍保留 cur 的高亮放大）。
    css += ".mroot .mk.dim{opacity:1 !important;filter:drop-shadow(0 3px 4px rgba(40,60,40,.22)) !important;transform:none !important}";
    return css;
  }

  function ensureMenuStyle() {
    try {
      var host = document.getElementById('xh-menu2');
      var root = host && host.shadowRoot;
      if (!root) return false;
      var base = '';
      try { if (typeof window.__xhPetwakeBase === 'function') base = window.__xhPetwakeBase() || ''; } catch (_) {}
      var el = root.querySelector('#aitab-menu-style');
      if (el && lastStyleBase === base && el.__aitabFor === base) return true;
      if (!el) {
        el = document.createElement('style');
        el.id = 'aitab-menu-style';
        root.appendChild(el);
      }
      el.textContent = buildMenuCss(base);
      el.__aitabFor = base;
      lastStyleBase = base;
      return true;
    } catch (_) {
      return false;
    }
  }

  function scheduleStyle() {
    styleTries = 0;
    (function tryOnce() {
      if (ensureMenuStyle()) return;
      if (styleTries++ >= 8) return;
      setTimeout(tryOnce, styleTries < 3 ? 60 : 220);
    })();
  }

  function rewriteMsg(msg) {
    if (!msg || msg.t !== 'open' || !msg.data) return msg;
    var data = msg.data;
    if (Array.isArray(data.main)) {
      for (var i = 0; i < data.main.length; i++) {
        var it = data.main[i];
        if (!it || !it.id || !LABELS[it.id]) continue;
        it.nm = LABELS[it.id];
        // 清掉子菜单 / 提示 / 禁用态：关闭桌宠「找文件」或贴边状态都不再变灰、不再拦截点击
        delete it.next;
        delete it.hint;
        delete it.keys;
        delete it.dot;
        delete it.dis;
        delete it.off;
        delete it.sub;
      }
    }
    return msg;
  }

  function wrapMenu(Menu2) {
    if (!Menu2 || typeof Menu2 !== 'object' || Menu2.__aitabToolbox) return Menu2;
    Menu2.__aitabToolbox = true;
    var rawInit = Menu2.init;
    var rawOnMsg = Menu2.onMsg;
    if (typeof rawInit === 'function') {
      Menu2.init = function (opts) {
        if (opts && typeof opts.send === 'function') {
          var rawSend = opts.send;
          var wrapped = {};
          for (var k in opts) {
            if (Object.prototype.hasOwnProperty.call(opts, k)) wrapped[k] = opts[k];
          }
          wrapped.send = function (ch, id) {
            if (ch === 'menu2-pick' && id && ACTIONS[id]) {
              sendAction(ACTIONS[id]);
              notifyMenuClosed();
              return;
            }
            return rawSend.apply(this, arguments);
          };
          opts = wrapped;
        }
        var r = rawInit.call(this, opts);
        scheduleStyle();
        return r;
      };
    }
    if (typeof rawOnMsg === 'function') {
      Menu2.onMsg = function (msg) {
        try { rewriteMsg(msg); } catch (_) {}
        var r = rawOnMsg.call(this, msg);
        scheduleStyle();
        return r;
      };
    }
    log('menu wrapped');
    return Menu2;
  }

  // 第三层兜底：ipcRenderer.send 改不了时，在 window 捕获阶段拦 Shadow DOM 里的菜单项点击
  function onCaptureClick(e) {
    if (ipcPatched) return;
    try {
      var path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      for (var i = 0; i < path.length; i++) {
        var el = path[i];
        if (!el || !el.dataset) continue;
        var id = el.dataset.id;
        if (!id || !ACTIONS[id]) continue;
        try { e.stopPropagation(); } catch (_) {}
        if (e.stopImmediatePropagation) { try { e.stopImmediatePropagation(); } catch (_) {} }
        try { e.preventDefault(); } catch (_) {}
        sendAction(ACTIONS[id]);
        notifyMenuClosed();
        try {
          if (current && typeof current.onMsg === 'function') current.onMsg({ t: 'close' });
        } catch (_) {}
        return;
      }
    } catch (_) {}
  }

  patchIpcSend();
  try { window.addEventListener('click', onCaptureClick, true); } catch (_) {}

  try {
    current = window.Menu2;
    Object.defineProperty(window, 'Menu2', {
      configurable: true,
      enumerable: true,
      get: function () { return current; },
      set: function (v) { current = wrapMenu(v); }
    });
  } catch (_) {}
  if (current) wrapMenu(current);
})();
