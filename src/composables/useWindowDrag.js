import { ref, onUnmounted } from 'vue'

/**
 * Electron 桌面悬浮窗拖动：渲染端 pointer 事件 + IPC 移动窗口。
 * 不依赖 -webkit-app-region：.window-stage 有 transform scale，原生拖拽区命中不可靠。
 *
 * - 仅桌面壳（window.aitab.getWindowPosition / moveWindow 都存在）生效，浏览器模式整体不绑定
 * - 主键 + 主指针才启动；窗口起点异步取，到达前只累计位移，到达后按最新指针位置补齐
 * - 位移超过阈值才判定为拖动（拖动中 html.is-dragging：全局 grabbing 光标 + 禁止选中）
 * - 拖动结束后消费紧随其后的 click，避免拖品牌胶囊 / 桌面胶囊误触发导航或展开
 */
const DRAG_THRESHOLD = 4

export function useWindowDrag(enabled) {
  const dragging = ref(false)
  let session = null
  let rafId = 0
  let pending = null
  let suppressClick = false
  let suppressTimer = 0

  function desktopApi() {
    if (!enabled) return null
    const a = typeof window !== 'undefined' ? window.aitab : null
    if (!a || typeof a.getWindowPosition !== 'function' || typeof a.moveWindow !== 'function') return null
    return a
  }

  function sendMove(x, y) {
    const a = desktopApi()
    if (!a) return
    try {
      const r = a.moveWindow(Math.round(x), Math.round(y))
      if (r && typeof r.catch === 'function') r.catch(() => {})
    } catch {}
  }

  function flush() {
    rafId = 0
    if (!pending) return
    const [x, y] = pending
    pending = null
    sendMove(x, y)
  }

  function queueMove(x, y) {
    pending = [x, y]
    if (!rafId) rafId = requestAnimationFrame(flush)
  }

  function setDragging(on) {
    dragging.value = on
    const root = document.documentElement
    if (on) root.classList.add('is-dragging')
    else root.classList.remove('is-dragging')
  }

  function finish() {
    if (!session) return
    const s = session
    session = null
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    window.removeEventListener('blur', onWindowBlur)
    try { s.el.releasePointerCapture?.(s.pointerId) } catch {}
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    // 落定最后一帧位置
    if (pending) {
      const [x, y] = pending
      pending = null
      if (s.ready) sendMove(x, y)
    }
    if (s.moved) {
      setDragging(false)
      // 拖动结束后浏览器仍会派发 click：消费掉它，避免误导航 / 误展开
      suppressClick = true
      clearTimeout(suppressTimer)
      suppressTimer = setTimeout(() => { suppressClick = false }, 0)
    }
  }

  function onPointerMove(e) {
    const s = session
    if (!s || e.pointerId !== s.pointerId) return
    const dx = e.screenX - s.startScreenX
    const dy = e.screenY - s.startScreenY
    s.lastDx = dx
    s.lastDy = dy
    if (!s.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      s.moved = true
      // 超过阈值才捕获指针：普通点击不抢 click 目标，品牌胶囊 / 桌面胶囊的点击照常触发
      try { s.el.setPointerCapture(s.pointerId) } catch {}
      setDragging(true)
    }
    if (s.ready) queueMove(s.winX + dx, s.winY + dy)
  }

  function onPointerUp(e) {
    if (!session || e.pointerId !== session.pointerId) return
    finish()
  }

  function onPointerCancel(e) {
    if (!session || e.pointerId !== session.pointerId) return
    finish()
  }

  function onWindowBlur() {
    finish()
  }

  /**
   * 在拖拽区元素的 pointerdown 上调用。
   * @param {PointerEvent} e
   * @param {string} [ignoreSelector] 命中这些后代元素时不启动拖动（按钮 / 输入框等）
   */
  function startDrag(e, ignoreSelector = '') {
    const a = desktopApi()
    if (!a || session) return
    if (e.button !== 0 || e.isPrimary === false) return
    const target = e.target instanceof Element ? e.target : null
    if (target && ignoreSelector && target.closest(ignoreSelector)) return
    const el = e.currentTarget
    if (!(el instanceof Element)) return
    // 阻止文本选中 / 原生拖拽（品牌胶囊是按钮，保留默认行为确保 click 正常触发）
    if (!(target && target.closest('button'))) e.preventDefault()
    const s = {
      el,
      pointerId: e.pointerId,
      startScreenX: e.screenX,
      startScreenY: e.screenY,
      lastDx: 0,
      lastDy: 0,
      winX: 0,
      winY: 0,
      ready: false,
      moved: false,
    }
    session = s
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('blur', onWindowBlur)
    // 异步取窗口起点；拖动中数据到达时按最新指针位移立即补齐
    Promise.resolve(a.getWindowPosition()).then((pos) => {
      if (session !== s) return
      if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
        finish()
        return
      }
      s.winX = pos.x
      s.winY = pos.y
      s.ready = true
      if (s.moved) queueMove(s.winX + s.lastDx, s.winY + s.lastDy)
    }).catch(() => {
      if (session === s) finish()
    })
  }

  /** click 处理器调用：若刚刚发生过拖动则吞掉这次 click 并返回 true */
  function consumeClick() {
    if (!suppressClick) return false
    suppressClick = false
    clearTimeout(suppressTimer)
    return true
  }

  onUnmounted(() => {
    finish()
    clearTimeout(suppressTimer)
    document.documentElement.classList.remove('is-dragging')
  })

  return { dragging, startDrag, consumeClick }
}
