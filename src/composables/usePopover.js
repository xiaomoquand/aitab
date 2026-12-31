import { ref, nextTick, onBeforeUnmount } from 'vue'
import { registerOverlay, unregisterOverlay } from './useOverlay.js'

/**
 * 浮层定位（apple-ui 交互层）：
 * - position: fixed + getBoundingClientRect，安全边 8px
 * - 下方放不下就翻到上方
 * - transform-origin 指向贴着触发元素的那条边
 * - 外部点击用捕获阶段 pointerdown（不是 click），触发元素本身不算外部
 * - Escape 走浮层栈，只关最上层
 *
 * 坐标换算（重要）：本应用整体被 `.window-stage` 的 transform: scale() 缩放，
 * 且 `.card` / `.drawer` 带 backdrop-filter —— 它们的 position: fixed 包含块
 * 不是视口，而是那个带 transform/filter 的祖先。直接写视口坐标会错位。
 * 这里用一枚同父级的探针元素实测「包含块原点在视口的位置」和「缩放系数」，
 * 不依赖对 DOM 层级的假设。
 *
 * @param {object} o
 * @param {string} [o.placement] 'bottom-end' | 'bottom-start' | 'bottom'
 * @param {number} [o.margin] 安全边（设计稿 px），默认 8
 * @param {string} [o.id] 浮层栈 id，默认自动生成
 */
let uid = 0

export function usePopover({ placement = 'bottom-end', margin = 8, id } = {}) {
  const open = ref(false)
  const style = ref({})
  const triggerEl = ref(null)
  const panelEl = ref(null)
  const overlayId = id || `popover-${++uid}`
  let bound = false
  let probe = null

  /** 实测包含块原点（视口坐标）与缩放系数 */
  function measureFrame() {
    const p = panelEl.value
    const host = p?.parentElement
    if (!host) return { ox: 0, oy: 0, scale: 1 }
    if (!probe || probe.parentElement !== host) {
      probe?.remove()
      probe = document.createElement('div')
      probe.setAttribute('aria-hidden', 'true')
      probe.style.cssText =
        'position:fixed;left:0;top:0;width:100px;height:100px;visibility:hidden;pointer-events:none;'
      host.appendChild(probe)
    }
    const r = probe.getBoundingClientRect()
    const scale = r.width > 0 ? r.width / 100 : 1
    return { ox: r.left, oy: r.top, scale: scale || 1 }
  }

  /** 可见边界：优先应用窗口（它 overflow:hidden 会裁掉溢出部分），否则退回视口 */
  function measureBounds() {
    const win = document.querySelector('.app-window')
    const r = win?.getBoundingClientRect()
    if (r && r.width > 0) return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
  }

  function place() {
    const t = triggerEl.value
    const p = panelEl.value
    if (!t || !p) return
    const { ox, oy, scale } = measureFrame()
    const tr = t.getBoundingClientRect()
    const b = measureBounds()
    // 全部换算到包含块的本地坐标系（设计稿 px）
    const tl = (tr.left - ox) / scale
    const tt = (tr.top - oy) / scale
    const tw = tr.width / scale
    const th = tr.height / scale
    const pw = p.offsetWidth
    const ph = p.offsetHeight
    const bl = (b.left - ox) / scale
    const bt = (b.top - oy) / scale
    const br = (b.right - ox) / scale
    const bb = (b.bottom - oy) / scale

    let top = tt + th + margin
    let originY = 'top'
    if (top + ph > bb - margin && tt - margin - ph >= bt + margin) {
      top = tt - margin - ph
      originY = 'bottom'
    }

    const align = placement.endsWith('end') ? 'right' : placement.endsWith('start') ? 'left' : 'center'
    let left
    if (align === 'right') left = tl + tw - pw
    else if (align === 'left') left = tl
    else left = tl + (tw - pw) / 2

    left = Math.min(Math.max(bl + margin, left), Math.max(bl + margin, br - pw - margin))
    top = Math.min(Math.max(bt + margin, top), Math.max(bt + margin, bb - ph - margin))

    style.value = {
      position: 'fixed',
      left: `${Math.round(left)}px`,
      top: `${Math.round(top)}px`,
      right: 'auto',
      bottom: 'auto',
      zIndex: 300,
      transformOrigin: `${align} ${originY}`,
    }
  }

  function onDocPointerDown(e) {
    if (!open.value) return
    if (panelEl.value?.contains(e.target) || triggerEl.value?.contains(e.target)) return
    close()
  }

  function bind() {
    if (bound) return
    bound = true
    window.addEventListener('pointerdown', onDocPointerDown, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
  }

  function unbind() {
    if (!bound) return
    bound = false
    window.removeEventListener('pointerdown', onDocPointerDown, true)
    window.removeEventListener('resize', place)
    window.removeEventListener('scroll', place, true)
  }

  async function show() {
    if (open.value) return
    open.value = true
    await nextTick()
    place()
    bind()
    registerOverlay({ id: overlayId, close, el: panelEl.value })
  }

  function close() {
    if (!open.value) return
    open.value = false
    unbind()
    unregisterOverlay(overlayId)
  }

  function toggle() {
    if (open.value) close()
    else show()
  }

  onBeforeUnmount(() => {
    unbind()
    unregisterOverlay(overlayId)
    probe?.remove()
    probe = null
  })

  return { open, style, triggerEl, panelEl, show, close, toggle, place }
}
