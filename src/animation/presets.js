/**
 * motion-v 动效预设（全站唯一出处）— 瑞士 × iOS 18 扁平
 * ------------------------------------------------------------
 * 四档时长 120 / 240 / 400 / 600ms，退场 = 入场 75%（180ms）。
 * 曲线只用 expo / quart 减速（入场）与 ease-in（退场）。
 * 禁用回弹与过冲：真实物体停止时是减速不是弹跳，回弹会把注意力引向动画本身。
 * 只动画化 transform 与 opacity（颜色过渡允许）。
 *
 * 说明：导出名 spring.* 为兼容既有调用点保留，实现已改为无回弹的 tween；
 * 新增代码请优先用 tween.out / tween.in / tween.focus。
 *
 * 注意：应用整体被 .window-stage 的 transform: scale() 缩放，
 * 不要使用 motion 的 `layout` / `layoutId`（按视口像素测量，会放大 1.22 倍），
 * 需要布局动画时用元素自身的 offsetLeft / offsetWidth 计算（见 components/ui/UiTabs.vue）。
 */

const EASE_OUT = [0.16, 1, 0.3, 1]; // expo out · 入场
const EASE_IN = [0.7, 0, 0.84, 0]; // 退场

export const spring = {
  /** 默认 UI：400ms 减速到位 */
  smooth: { type: 'tween', duration: 0.4, ease: EASE_OUT },
  /** 快速响应：开关、指示条 240ms */
  snappy: { type: 'tween', duration: 0.24, ease: EASE_OUT },
  /** 抽屉、面板：400ms */
  sheet: { type: 'tween', duration: 0.4, ease: EASE_OUT },
  /** 弹窗：400ms，与 smooth 一致（无过冲） */
  bouncy: { type: 'tween', duration: 0.4, ease: EASE_OUT },
}

export const tween = {
  out: { type: 'tween', duration: 0.24, ease: EASE_OUT },
  in: { type: 'tween', duration: 0.18, ease: EASE_IN },
  /** 入场揭示：标题 / 页面切换 */
  focus: { type: 'tween', duration: 0.4, ease: EASE_OUT },
}

/** 旧工具函数保留导出（当前没有调用点） */
export function project(initialVelocity, decelerationRate = 0.998) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate)
}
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
  /** 弹窗：0.96 放大到位，退场缩到 0.98（无过冲） */
  dialog: {
    initial: { opacity: 0, scale: 0.96 },
    animate: { opacity: 1, scale: 1, transition: spring.smooth },
    exit: { opacity: 0, scale: 0.98, transition: tween.in },
  },
  /** 弹出层：锚定触发边（transform-origin 来自 reka popper） */
  popper: {
    initial: { opacity: 0, scale: 0.97 },
    animate: { opacity: 1, scale: 1, transition: spring.snappy },
    exit: { opacity: 0, scale: 0.97, transition: tween.in },
  },
  /** 右侧抽屉：进出同一路径 */
  drawer: {
    initial: { x: '100%' },
    animate: { x: 0, transition: spring.sheet },
    exit: { x: '100%', transition: tween.in },
  },
  /** 列表项：上移淡入 / 淡出 */
  listItem: {
    initial: { opacity: 0, y: -6 },
    animate: { opacity: 1, y: 0, transition: spring.snappy },
    exit: { opacity: 0, transition: tween.in },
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
 * 标题逐字入场（BlurText 组件沿用此名）：
 * 瑞士规范禁止模糊，改为逐字上浮 + 淡入，间隔 12ms，最多前 8 个字符参与错峰。
 */
export const blurText = {
  container: {
    animate: { transition: { staggerChildren: 0.02, delayChildren: 0.02 } },
  },
  char: {
    initial: { opacity: 0, y: 6 },
    animate: (i) => ({
      opacity: 1,
      y: 0,
      transition: { delay: Math.min(i, 8) * 0.012, ...tween.out },
    }),
  },
}
