import { ref, computed, onBeforeUnmount } from 'vue'

/**
 * 侧边抽屉拖拽关闭（apple-ui 交互层）：
 * - 四态：idle → tracking → dragging → settling
 * - 8px 抖动容差，超过才 setPointerCapture（不抢普通点击）
 * - 跟手 1:1；反方向给橡皮筋阻尼
 * - 松手判定：位移 > 40px 或速度 > 0.5px/ms → 关闭，否则回弹
 * - dragging 期间 transition: none；settling 用主曲线
 *
 * 缩放换算：本应用整体被 `.window-stage` 的 transform: scale() 缩放，
 * pointer 事件的 clientX 是视口 px，而 translateX 作用在缩放前的本地坐标系。
 * 这里按「元素实测宽 / 布局宽」求缩放系数，把位移换算回本地 px，保证 1:1 跟手。
 *
 * 绑定方式：把手（header）上 @pointerdown="onPointerDown"，根节点 :style="style"
 *
 * @param {object} o
 * @param {Function} o.onClose 判定为关闭时调用
 * @param {number} [o.direction] -1 = 向左拖为关闭方向（右侧抽屉），1 = 向右
 */
export function useSheetDrag({
  onClose,
  threshold = 40,
  velocityThreshold = 0.5,
  tolerance = 8,
  direction = -1,
} = {}) {
  const offset = ref(0)
  const dragging = ref(false)
  const settling = ref(false)

  let state = 'idle'
  let sx = 0
  let sy = 0
  let lx = 0
  let lt = 0
  let v = 0
  let pid = null
  let target = null
  let scale = 1
  let settleTimer = null

  /** 实测当前元素的缩放系数（视口宽 / 布局宽） */
  function measureScale(el) {
    if (!el) return 1
    const w = el.offsetWidth
    if (!w) return 1
    const s = el.getBoundingClientRect().width / w
    return s > 0 ? s : 1
  }

  function onPointerDown(e) {
    if (state !== 'idle') return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // 不抢控件：按钮 / 输入框 / 显式标记的区域内不启动拖拽
    if (e.target.closest?.('button, a, input, select, textarea, [role="button"], [data-no-drag]')) return
    state = 'tracking'
    pid = e.pointerId
    sx = lx = e.clientX
    sy = e.clientY
    lt = performance.now()
    v = 0
    target = e.currentTarget
    scale = measureScale(target)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }

  function onPointerMove(e) {
    if (state === 'idle') return
    // 换算到本地（设计稿）坐标系，容差与阈值都按设计稿 px 计
    const dx = (e.clientX - sx) / scale
    const dy = (e.clientY - sy) / scale
    if (state === 'tracking') {
      if (Math.abs(dx) < tolerance && Math.abs(dy) < tolerance) return
      // 以横向为主才进入拖拽，纵向手势留给内容滚动
      if (Math.abs(dx) < Math.abs(dy)) {
        cleanup()
        return
      }
      state = 'dragging'
      dragging.value = true
      settling.value = false
      clearTimeout(settleTimer)
      try {
        target?.setPointerCapture?.(pid)
      } catch {}
    }
    const now = performance.now()
    const dt = now - lt
    // 速度采样做指数平滑，且忽略过短的帧间隔：
    // 单帧大位移（合成事件 / 掉帧）会让瞬时速度爆表，误判为「快速甩动」
    if (dt >= 8) {
      const sample = (e.clientX - lx) / scale / dt
      v = v === 0 ? sample : v * 0.6 + sample * 0.4
      lx = e.clientX
      lt = now
    }
    let next = dx
    // 反方向橡皮筋：0.3 阻尼，不用硬停
    if ((direction < 0 && next > 0) || (direction > 0 && next < 0)) next *= 0.3
    offset.value = next
  }

  function onPointerUp() {
    if (state === 'idle') return
    const wasDragging = state === 'dragging'
    const off = offset.value
    const speed = v
    cleanup()
    if (!wasDragging) {
      offset.value = 0
      return
    }
    const moved = direction < 0 ? -off : off
    const fast = direction < 0 ? speed < -velocityThreshold : speed > velocityThreshold
    settling.value = true
    if (moved > threshold || fast) {
      // 先滑出再卸载，避免退出动画被打断
      offset.value = (direction < 0 ? -1 : 1) * Math.max(moved, 360)
      settleTimer = setTimeout(() => {
        offset.value = 0
        settling.value = false
        onClose?.()
      }, 260)
    } else {
      offset.value = 0
      settleTimer = setTimeout(() => {
        settling.value = false
      }, 260)
    }
  }

  function cleanup() {
    state = 'idle'
    dragging.value = false
    try {
      target?.releasePointerCapture?.(pid)
    } catch {}
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
    target = null
    pid = null
  }

  const style = computed(() => ({
    transform: offset.value ? `translateX(${Math.round(offset.value)}px)` : '',
    transition: dragging.value
      ? 'none'
      : settling.value
        ? 'transform var(--dur-4) var(--ease-apple)'
        : '',
  }))

  onBeforeUnmount(() => {
    clearTimeout(settleTimer)
    cleanup()
  })

  return { offset, dragging, settling, style, onPointerDown }
}
