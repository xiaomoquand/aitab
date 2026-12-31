/**
 * 列表入场 stagger（apple-ui 交互层）：
 * 40ms 步长，400ms 封顶，避免长列表最后几项迟迟不出现。
 *
 * @param {number} index 元素在列表中的序号
 * @param {object} [o]
 * @param {number} [o.step=40] 步长（ms）
 * @param {number} [o.max=400] 封顶（ms）
 * @param {number} [o.base=0] 起始延迟（ms）
 * @returns {string} 可直接用于 animation-delay
 */
export function staggerDelay(index, { step = 40, max = 400, base = 0 } = {}) {
  const i = Number.isFinite(index) ? Math.max(0, index) : 0
  return `${base + Math.min(i * step, max)}ms`
}
