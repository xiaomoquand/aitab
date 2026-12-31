/**
 * motion-v 动效预设（全站唯一出处）
 * ------------------------------------------------------------
 * 与 Apple「Designing Fluid Interfaces」参数一一对应：
 *   bounce 0        ≈ damping 1.0（临界阻尼，默认 UI）
 *   bounce 0.2~0.3  ≈ damping 0.8（带动量的手势 / 弹窗）
 *   duration        ≈ response（秒）
 * 进出场同路径：出场用入场的反向缓动（ease-in），时长更短。
 *
 * 注意：应用整体被 .window-stage 的 transform: scale() 缩放，
 * 不要使用 motion 的 `layout` / `layoutId`（按视口像素测量，会放大 1.22 倍），
 * 需要布局动画时用元素自身的 offsetLeft / offsetWidth 计算（见 components/ui/UiTabs.vue）。
 */

export const spring = {
  /** 默认 UI：无回弹 */
  smooth: { type: 'spring', bounce: 0, duration: 0.4 },
  /** 快速响应：开关、指示条 */
  snappy: { type: 'spring', bounce: 0, duration: 0.3 },
  /** 带动量：抽屉、甩动落位 */
  sheet: { type: 'spring', bounce: 0.2, duration: 0.4 },
  /** 弹窗：Apple Alert 的轻微过冲 */
  bouncy: { type: 'spring', bounce: 0.25, duration: 0.45 },
}

export const tween = {
  out: { type: 'tween', duration: 0.2, ease: [0.32, 0.72, 0, 1] },
  in: { type: 'tween', duration: 0.16, ease: [0.4, 0, 1, 1] },
  /** 模糊聚焦：标题入场 */
  focus: { type: 'tween', duration: 0.36, ease: [0.22, 1, 0.36, 1] },
}

/** Apple 的动量投射：v(px/s) → 还要滑多远 */
export function project(initialVelocity, decelerationRate = 0.998) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate)
}

/** 橡皮筋：越过边界后渐进减速 */
export function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot))
}

export const variants = {
  /** 遮罩：只动透明度 */
  overlay: {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: tween.out },
    exit: { opacity: 0, transition: tween.in },
  },
  /** Apple Alert：从 1.1 缩到位，退场缩到 0.94 */
  dialog: {
    initial: { opacity: 0, scale: 1.1 },
    animate: { opacity: 1, scale: 1, transition: spring.bouncy },
    exit: { opacity: 0, scale: 0.94, transition: tween.in },
  },
  /** 弹出层：锚定触发边（transform-origin 来自 reka popper） */
  popper: {
    initial: { opacity: 0, scale: 0.96 },
    animate: { opacity: 1, scale: 1, transition: spring.snappy },
    exit: { opacity: 0, scale: 0.96, transition: tween.in },
  },
  /** 右侧抽屉：进出同一路径 */
  drawer: {
    initial: { x: '100%' },
    animate: { x: 0, transition: spring.sheet },
    exit: { x: '100%', transition: tween.in },
  },
  /** 列表项：弹簧入场 / 缩放淡出退场（React Bits Animated List 口径） */
  listItem: {
    initial: { opacity: 0, y: -8, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1, transition: spring.snappy },
    exit: { opacity: 0, scale: 0.96, transition: tween.in },
  },
  /** 淡入上浮（页面内容入场） */
  rise: {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0, transition: spring.snappy },
  },
}

/** 页面内容错落入场：用 variants 的 stagger，而不是逐个算 delay */
export function staggerChildren(step = 0.04) {
  return { animate: { transition: { staggerChildren: step } } }
}

/**
 * Blur Text（React Bits）：逐字模糊聚焦入场。
 * 返回可直接绑定到 motion 组件的 variants；custom 传字符下标。
 */
export const blurText = {
  container: {
    animate: { transition: { staggerChildren: 0.025, delayChildren: 0.04 } },
  },
  char: {
    initial: { opacity: 0, filter: 'blur(6px)', y: 4 },
    animate: (i) => ({
      opacity: 1,
      filter: 'blur(0px)',
      y: 0,
      transition: { delay: i * 0.012, ...tween.focus },
    }),
  },
}
