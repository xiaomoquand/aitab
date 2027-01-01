// xh-quiet-ui: adds the 「专注时安静在角落」 card to the 桌面互动 page of the
// settings window. The card only talks to the patch's own ipc channels, so the
// protected app archive stays untouched.
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__xhQuietUI) return;
  window.__xhQuietUI = true;

  var ipc = null;
  try {
    if (typeof ipcRenderer !== 'undefined') ipc = ipcRenderer;
    else if (typeof require === 'function') ipc = require('electron').ipcRenderer;
  } catch (_) {}
  if (!ipc) return;

  var CARD_ID = 'xhQuietRow';
  var cfg = { onMax: false, onFocus: false, corner: 'right' };
  var lastState = null;
  var gotPush = false;

  var HTML =
    '<div class="fc-wide-top">' +
      '<div class="fc-head">' +
        '<img class="fc-ico" src="../assets/settings/ic_act.png" alt="">' +
        '<div class="fc-title-wrap">' +
          '<div class="fc-title">专注时安静在角落 <span class="fc-tag">全局</span></div>' +
          '<div class="fc-sub" id="xhQuietHint">有窗口最大化或处于焦点时，小黑走到角落安静待着（不乱动、不出声）；鼠标不动 3 分钟自动解除；全屏时不生效</div>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="item" style="margin-top:14px">' +
      '<span class="t">窗口最大化时<small>检测到任意窗口被最大化</small></span>' +
      '<button type="button" class="sw" role="switch" aria-checked="false" data-xhq="onMax" aria-label="窗口最大化时安静"></button>' +
    '</div>' +
    '<div class="item" style="margin-top:12px">' +
      '<span class="t">窗口获得焦点时<small>前台有普通窗口处于激活状态（不含小黑自己的窗口）</small></span>' +
      '<button type="button" class="sw" role="switch" aria-checked="false" data-xhq="onFocus" aria-label="窗口获得焦点时安静"></button>' +
    '</div>' +
    '<div class="item" style="margin-top:12px">' +
      '<span class="t">安静时的位置</span>' +
      '<div class="seg" role="radiogroup" aria-label="安静时的位置">' +
        '<button type="button" role="radio" data-xhqpos="right">右下角</button>' +
        '<button type="button" role="radio" data-xhqpos="left">左下角</button>' +
        '<button type="button" role="radio" data-xhqpos="stay">原地不动</button>' +
      '</div>' +
    '</div>' +
    '<div class="item" style="margin-top:12px">' +
      '<span class="t">当前状态<small id="xhQuietState">未安静</small></span>' +
    '</div>';

  function render() {
    var card = document.getElementById(CARD_ID);
    if (!card) return;
    var sws = card.querySelectorAll('button[data-xhq]');
    for (var i = 0; i < sws.length; i++) {
      var k = sws[i].getAttribute('data-xhq');
      var on = !!cfg[k];
      sws[i].classList.toggle('on', on);
      sws[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
    var segs = card.querySelectorAll('button[data-xhqpos]');
    for (var j = 0; j < segs.length; j++) {
      var on2 = segs[j].getAttribute('data-xhqpos') === cfg.corner;
      segs[j].classList.toggle('on', on2);
      segs[j].setAttribute('aria-checked', on2 ? 'true' : 'false');
    }
    var st = document.getElementById('xhQuietState');
    if (st) st.textContent = statusText();
  }

  function statusText() {
    if (!cfg.onMax && !cfg.onFocus) return '两个开关都没开，不会触发';
    if (!lastState) return '读取中…';
    if (lastState.quiet) {
      return lastState.reason === 'max' ? '已安静：检测到最大化窗口'
        : lastState.reason === 'focus' ? '已安静：检测到焦点窗口'
        : '已安静';
    }
    if (lastState.lastWhy === 'idle') return '未安静（鼠标静止满 3 分钟，已自动解除）';
    return '未安静（条件未满足或当前处于全屏）';
  }

  function send() {
    try { ipc.send('xh-quiet:set', { onMax: cfg.onMax, onFocus: cfg.onFocus, corner: cfg.corner }); } catch (_) {}
  }

  function wire(card) {
    card.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var k = t.getAttribute('data-xhq');
      if (k) {
        cfg[k] = !cfg[k];
        render();
        send();
        return;
      }
      var pos = t.getAttribute('data-xhqpos');
      if (pos) {
        cfg.corner = pos;
        render();
        send();
      }
    });
  }

  function build() {
    if (document.getElementById(CARD_ID)) return true;
    var pane = document.querySelector('[data-pg="play"]');
    if (!pane) return false;
    var card = document.createElement('div');
    card.className = 'fcard';
    card.id = CARD_ID;
    card.innerHTML = HTML;
    pane.appendChild(card);
    wire(card);
    render();
    return true;
  }

  function pull() {
    try {
      var p = ipc.invoke('xh-quiet:get');
      if (p && typeof p.then === 'function') {
        p.then(function (s) {
          if (!s || typeof s !== 'object') return;
          if (gotPush) return; // 已经有推送了，别用可能过期的拉取结果覆盖
          if (s.cfg) {
            cfg.onMax = !!s.cfg.onMax;
            cfg.onFocus = !!s.cfg.onFocus;
            if (s.cfg.corner) cfg.corner = s.cfg.corner;
          }
          lastState = s;
          render();
        }).catch(function () {});
      }
    } catch (_) {}
  }

  try {
    ipc.on('xh-quiet:status', function (_e, s) {
      gotPush = true;
      lastState = s || null;
      if (s && s.cfg) {
        cfg.onMax = !!s.cfg.onMax;
        cfg.onFocus = !!s.cfg.onFocus;
        if (s.cfg.corner) cfg.corner = s.cfg.corner;
      }
      render();
    });
  } catch (_) {}

  // 设置页是静态 HTML，但保险起见做几次重试
  var tries = 0;
  function attempt() {
    if (build()) { pull(); return; }
    if (++tries > 40) return;
    setTimeout(attempt, 250);
  }
  attempt();

  // 面板被整体重绘时把卡片补回去
  try {
    var mo = new MutationObserver(function () {
      if (!document.getElementById(CARD_ID)) { tries = 0; attempt(); }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (_) {}
})();
