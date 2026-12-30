/* 单实例作用域初始化器
   —— 按《24 组动效组件 · 实现代码与接入规范》「§2.3 单实例作用域初始化器」实现，
      并补充了 SPA 卸载时需要的清理（移除初始化期间注册的全局监听 / 定时器 / rAF）。

   scriptText：组件完整脚本源码（library.js 里原样保存，未改写）
   rootEl    ：组件根节点（带 .c-xxx 根类名）
   rootClass ：根类名，例如 'c-direction-tabs'
   返回      ：dispose()，组件卸载时调用 */

export function initSingleMotionComp(scriptText, rootEl, rootClass, scriptReplace) {
  if (!rootEl || rootEl.dataset.__motionInited === '1') return () => {}

  // 文档把「脚本里的 const TEXT 字符串」等列为可替换文案位置：
  // 只做整串字面量替换，默认不传时脚本保持原样
  let source = scriptText
  for (const [from, to] of scriptReplace || []) {
    if (!source.includes(from)) {
      throw new Error('脚本里找不到要替换的文案：' + from)
    }
    source = source.split(from).join(to)
  }

  // 分号前缀防止 JS 自动分号插入（ASI）陷阱：前一行若以数组或表达式结尾，[__root] 会被当成下标取值
  const scoped = source.split("document.querySelectorAll('." + rootClass + "')").join(';[__root]')
  if (scoped === source) {
    throw new Error('请手动检查该脚本的根选择器：' + rootClass)
  }

  const win = window
  const listeners = []
  const intervals = []
  const timeouts = []
  const frames = []
  const observers = []
  const orig = {
    addEventListener: win.addEventListener,
    setInterval: win.setInterval,
    setTimeout: win.setTimeout,
    requestAnimationFrame: win.requestAnimationFrame,
    MutationObserver: win.MutationObserver,
  }

  // 仅在脚本同步执行期间接管全局注册，拿到可清理的句柄后立即还原
  win.addEventListener = function (type, handler, options) {
    listeners.push([type, handler, options])
    return orig.addEventListener.call(win, type, handler, options)
  }
  win.setInterval = function (...args) {
    const id = orig.setInterval.apply(win, args)
    intervals.push(id)
    return id
  }
  win.setTimeout = function (...args) {
    const id = orig.setTimeout.apply(win, args)
    timeouts.push(id)
    return id
  }
  win.requestAnimationFrame = function (cb) {
    const id = orig.requestAnimationFrame.call(win, cb)
    frames.push(id)
    return id
  }
  // 个别组件（如思考流光字）会观察 documentElement 的 class，卸载时要断开
  win.MutationObserver = function (cb) {
    const mo = new orig.MutationObserver(cb)
    observers.push(mo)
    return mo
  }

  try {
    rootEl.dataset.__motionInited = '1'
    // 原脚本形如 document.querySelectorAll('.c-xxx').forEach((el) => { ... })，替换后是 ;[__root].forEach(...)
    // 因此这里直接传根节点本身（由外层的 [] 包成单元素数组）
    new Function('__root', scoped + '\n')(rootEl)
  } finally {
    win.addEventListener = orig.addEventListener
    win.setInterval = orig.setInterval
    win.setTimeout = orig.setTimeout
    win.requestAnimationFrame = orig.requestAnimationFrame
    win.MutationObserver = orig.MutationObserver
  }

  let disposed = false
  return function dispose() {
    if (disposed) return
    disposed = true
    // 先让组件自己收尾（存在这些 API 时）
    try {
      if (typeof rootEl.rpStop === 'function') rootEl.rpStop()
      if (typeof rootEl.mgFree === 'function') rootEl.mgFree()
      if (typeof rootEl.ptStop === 'function') rootEl.ptStop()
    } catch {}
    listeners.forEach(([type, handler, options]) => {
      try {
        win.removeEventListener(type, handler, options)
      } catch {}
    })
    intervals.forEach((id) => clearInterval(id))
    timeouts.forEach((id) => clearTimeout(id))
    frames.forEach((id) => cancelAnimationFrame(id))
    observers.forEach((mo) => {
      try {
        mo.disconnect()
      } catch {}
    })
    listeners.length = intervals.length = timeouts.length = frames.length = observers.length = 0
    delete rootEl.dataset.__motionInited
  }
}
