// xh-dbl-menu: remap double-click / double-tap on the pet to the original
// right-click menu, instead of the cat<->human morph.
//
// Why: on a touch screen the long-press right-click gets judged as a
// long-press drag, so the menu is hard to reach. Double-tap is reliable, so we
// route it into the app's own right-click path. Right-click itself is untouched.
//
// The app archive is not touched. We only wrap Pet.dblclick - the single funnel
// the app's own onDbl handler ends in - and only redirect it when the call
// originates from a real double-click / double-tap gesture. Morphs driven by
// commands (CmdDispatch 'dbl' / 'toggleForm', i.e. the "变成人" menu entry) run
// outside any event dispatch and keep working exactly as before.
//
// Gesture detection reads window.event rather than using our own listeners:
// this script is injected after the app registers its handlers, so for events
// dispatched straight onto window our listeners could run too late. window.event
// is order independent and leaves no residual state behind.
(function () {
  if (typeof window === 'undefined' || window.__xhDblMenu) return;
  if (typeof ipcRenderer === 'undefined' || typeof process === 'undefined' || !process.versions || !process.versions.electron) return;
  window.__xhDblMenu = true;

  var wrapped = null;
  var lastReportAt = 0;

  function report(msg) {
    try { ipcRenderer.send('xh-patch:log', '[dbl-menu] ' + msg); } catch (_) {}
  }

  // Reuse the app's own right-click handling: a button===2 mousedown travels
  // the exact same onDown path a physical right-click would take (hit test,
  // heixiu vs pet target, openMenu). The right-click branch returns before any
  // press state is created, so no matching mouseup is needed.
  function openMenuAt(x, y) {
    try {
      window.dispatchEvent(new MouseEvent('mousedown', {
        clientX: x, clientY: y,
        button: 2, buttons: 2, detail: 1,
        bubbles: true, cancelable: true, composed: true, view: window
      }));
      return true;
    } catch (_) {
      return false;
    }
  }

  // The event currently being dispatched, or null. A command-driven morph
  // arrives from an ipc callback with no event in flight - that is how we tell
  // the two apart.
  function currentEvent() {
    try { return window.event || null; } catch (_) { return null; }
  }

  // Coordinates of the gesture that triggered this call, or null if the call
  // did not come from a double-click / double-tap.
  function gesturePoint() {
    var ev = currentEvent();
    if (!ev || typeof ev.clientX !== 'number' || typeof ev.clientY !== 'number') return null;
    if (!isFinite(ev.clientX) || !isFinite(ev.clientY)) return null;
    // Mouse: the app's dblclick listener calls onDbl -> Pet.dblclick.
    if (ev.type === 'dblclick') return { x: ev.clientX, y: ev.clientY };
    // Touch: the app raises its tap2 double-tap from inside its pointerup handler.
    if (ev.type === 'pointerup' && ev.pointerType === 'touch') return { x: ev.clientX, y: ev.clientY };
    return null;
  }

  function patch() {
    if (typeof Pet === 'undefined' || !Pet || typeof Pet.dblclick !== 'function') return false;
    if (Pet.dblclick === wrapped) return true;
    var orig = Pet.dblclick;
    wrapped = function () {
      var pt = gesturePoint();
      if (pt && openMenuAt(pt.x, pt.y)) {
        var now = Date.now();
        if (now - lastReportAt > 3000) { lastReportAt = now; report('dblclick redirected -> right mousedown at ' + Math.round(pt.x) + ',' + Math.round(pt.y)); }
        return;
      }
      return orig.apply(this, arguments);
    };
    try {
      Pet.dblclick = wrapped;
    } catch (e) {
      wrapped = null;
      report('assign failed: ' + (e && e.message));
      return false;
    }
    return Pet.dblclick === wrapped;
  }

  if (patch()) {
    report('Pet.dblclick wrapped OK');
  } else {
    var tries = 0;
    var timer = setInterval(function () {
      if (patch()) { clearInterval(timer); report('Pet.dblclick wrapped OK (delayed)'); }
      else if (++tries > 200) { clearInterval(timer); report('Pet.dblclick NOT found after 20s'); }
    }, 100);
    try { timer.unref && timer.unref(); } catch (_) {}
  }
})();
