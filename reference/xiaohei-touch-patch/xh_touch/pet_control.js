// xh-pet-control: 班级 AI 工具箱 → 小黑桌宠的指令执行端（渲染进程注入）。
//
// 工具箱通过本地桥 /__petwake/cmd 下发指令（例如设置页「让小黑说句话」、随机点名播报、
// AI 助手 pet_say 工具），本脚本轮询 /__petwake/cmd?since=seq 并执行：
//   - say  {text, seconds, tone} -> Bubble.say(text, seconds, undefined, tone)
//   - ping {}                    -> 仅回执，用于确认桌宠端在线
// 执行后 POST /__petwake/ack {seq, ok, error}，工具箱可在 /__petwake/state.cmdAck 看到回执。
// 纯渲染端注入脚本，不改 app.asar；由 install.js 在 petwake.js 之后注入。
(function () {
  if (typeof window === 'undefined' || window.__xhPetControl) return;
  if (typeof ipcRenderer === 'undefined' || typeof fetch !== 'function') return;
  window.__xhPetControl = true;

  var POLL_MS = 600;
  var lastSeq = 0;
  var busy = false;
  var started = false;
  var lastLogMsg = '';
  var lastLogAt = 0;

  function log(msg) {
    var now = Date.now();
    if (msg === lastLogMsg && now - lastLogAt < 1500) return;
    lastLogMsg = msg;
    lastLogAt = now;
    try { ipcRenderer.send('xh-patch:log', '[pet-control] ' + msg); } catch (_) {}
  }

  function ack(seq, ok, error) {
    try {
      if (typeof window.__xhPetwakeSend === 'function') {
        window.__xhPetwakeSend('/__petwake/ack', { seq: seq, ok: !!ok, error: error || '' });
      }
    } catch (_) {}
  }

  function doSay(arg) {
    var text = arg && typeof arg.text === 'string' ? arg.text.replace(/\s+/g, ' ').trim() : '';
    if (!text) return { ok: false, error: 'empty-text' };
    var seconds = Number(arg && arg.seconds) || 4;
    if (seconds < 1) seconds = 1;
    if (seconds > 15) seconds = 15;
    var tone = arg && typeof arg.tone === 'string' && arg.tone ? arg.tone : undefined;
    try {
      if (typeof Bubble !== 'undefined' && Bubble && typeof Bubble.say === 'function') {
        Bubble.say(text, seconds, undefined, tone);
        return { ok: true };
      }
    } catch (e) {
      return { ok: false, error: 'say-error: ' + (e && e.message ? e.message : e) };
    }
    return { ok: false, error: 'bubble-unavailable' };
  }

  function execCmd(c) {
    if (!c || typeof c !== 'object') return;
    var seq = Number(c.seq) || 0;
    if (!seq) return;
    var cmd = String(c.cmd || '').toLowerCase();
    if (cmd === 'say') {
      var r = doSay(c.arg || {});
      ack(seq, r.ok, r.error || '');
      log('say ' + (r.ok ? 'ok' : 'failed: ' + r.error));
      return;
    }
    if (cmd === 'ping') {
      ack(seq, true, '');
      return;
    }
    ack(seq, false, 'unknown-cmd');
  }

  // 桌宠窗口是整屏透明 canvas（例如 1920×1032），窗口矩形不能代表小黑的位置；
  // 贴图真实位置在 Pet 全局对象里：Pet.x / Pet.y 为脚底中心，Pet.headTop() 返回头顶 [x, y]。
  // 换算成屏幕坐标的「贴图框」{x,y,w,h} 上报给桥，工具箱据此把迷你计时浮层贴到小黑头顶。
  function petBox() {
    try {
      if (typeof Pet === 'undefined' || !Pet) return null;
      if (Pet.hidden) return null;
      var x = Number(Pet.x);
      var y = Number(Pet.y);
      if (!isFinite(x) || !isFinite(y)) return null;
      var top = y;
      try {
        if (typeof Pet.headTop === 'function') {
          var ht = Pet.headTop();
          if (ht && isFinite(Number(ht[1]))) top = Math.min(top, Number(ht[1]));
        }
      } catch (_) {}
      var halfW = 56;
      try {
        var r = null;
        if (typeof FormProtocol !== 'undefined' && FormProtocol && typeof FormProtocol.bodyR === 'function') {
          r = Number(FormProtocol.bodyR(Pet));
        }
        if ((!isFinite(r) || r <= 0) && typeof Pet.bodyR === 'function') r = Number(Pet.bodyR());
        if (isFinite(r) && r > 0) halfW = Math.min(220, Math.max(30, r));
      } catch (_) {}
      var sx = Number(window.screenX) || 0;
      var sy = Number(window.screenY) || 0;
      var h = Math.round(y - top);
      if (h <= 0) return null;
      return {
        x: Math.round(sx + x - halfW),
        y: Math.round(sy + top),
        w: Math.round(halfW * 2),
        h: h,
      };
    } catch (_) {
      return null;
    }
  }

  function tick() {
    if (busy) return;
    if (typeof window.__xhPetwakeGet !== 'function') return;
    busy = true;
    var p;
    try {
      // 顺带上报小黑的贴图框（屏幕 DIP 坐标），工具箱桌面版据此把迷你计时浮层贴到小黑头顶
      var qs = '?since=' + lastSeq;
      try {
        var box = petBox();
        if (box) {
          qs += '&bx=' + box.x + '&by=' + box.y + '&bw=' + box.w + '&bh=' + box.h;
        }
        qs += '&pdpr=' + (Number(window.devicePixelRatio) || 1);
      } catch (_) {}
      p = window.__xhPetwakeGet('/__petwake/cmd' + qs, 1500);
    } catch (_) {
      busy = false;
      return;
    }
    Promise.resolve(p).then(function (j) {
      if (!j || j.ok !== true) return;
      var seq = Number(j.seq) || 0;
      if (seq < lastSeq) lastSeq = 0;
      var list = Array.isArray(j.cmds) ? j.cmds : [];
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (!c || (Number(c.seq) || 0) <= lastSeq) continue;
        lastSeq = Number(c.seq) || lastSeq;
        execCmd(c);
      }
    }).catch(function () {}).then(function () {
      busy = false;
    });
  }

  function start() {
    if (started) return;
    started = true;
    try { setInterval(tick, POLL_MS); } catch (_) {}
    try { setTimeout(tick, 900); } catch (_) {}
    log('loaded');
  }

  start();
})();
