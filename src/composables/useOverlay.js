/**
 * 浮层栈（apple-ui 交互层）：
 * - Escape 只关闭最上层浮层（捕获阶段统一处理，避免多个浮层同时响应）
 * - 打开时焦点进入浮层，关闭后焦点回到触发元素
 * - 可选锁定背景滚动容器，关闭时还原原值
 *
 * 用法：
 *   onMounted(() => registerOverlay({ id: 'xxx', close: () => emit('close'), el: rootRef.value, lockScroll: scrollEl }))
 *   onBeforeUnmount(() => unregisterOverlay('xxx'))
 */

const stack = []
let bound = false

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function onKeydown(e) {
  if (e.key !== 'Escape') return
  const top = stack[stack.length - 1]
  if (!top) return
  e.preventDefault()
  e.stopPropagation()
  top.close()
}

function ensureBound() {
  if (bound || typeof window === 'undefined') return
  bound = true
  window.addEventListener('keydown', onKeydown, true)
}

/**
 * @param {object} o
 * @param {string} o.id 唯一标识
 * @param {Function} o.close 关闭回调（Escape 触发）
 * @param {HTMLElement|null} [o.el] 浮层根节点，用于焦点进入
 * @param {HTMLElement|null} [o.lockScroll] 需要锁定的背景滚动容器
 */
export function registerOverlay({ id, close, el = null, lockScroll = null }) {
  ensureBound()
  if (stack.some((o) => o.id === id)) return
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const entry = { id, close, el, trigger, lockScroll, prevOverflow: '' }
  if (lockScroll) {
    entry.prevOverflow = lockScroll.style.overflow
    lockScroll.style.overflow = 'hidden'
  }
  stack.push(entry)
  if (el) {
    const target = el.matches?.(FOCUSABLE) ? el : el.querySelector(FOCUSABLE)
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }
}

export function unregisterOverlay(id) {
  const i = stack.findIndex((o) => o.id === id)
  if (i < 0) return
  const wasTop = i === stack.length - 1
  const [entry] = stack.splice(i, 1)
  if (entry.lockScroll) entry.lockScroll.style.overflow = entry.prevOverflow
  // 只有被移除的是栈顶时才把焦点还给它的触发元素；
  // 若它上面还有浮层，焦点必须留在更上层，避免多层浮层互相抢焦点
  if (wasTop && entry.trigger && document.contains(entry.trigger)) {
    entry.trigger.focus({ preventScroll: true })
  }
}

export function topOverlayId() {
  return stack.length ? stack[stack.length - 1].id : null
}

export function overlayCount() {
  return stack.length
}
