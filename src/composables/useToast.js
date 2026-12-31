import { toast as sonner } from 'vue-sonner'

/**
 * Toast：委托给 vue-sonner（Sonner 的 Vue 移植：堆叠、悬停展开、滑动关闭、
 * 键盘 ⌥+T 聚焦），保留项目原有 useToast().toast(message, type, duration) 接口。
 * <Toaster /> 在 App.vue 根部挂载一次。
 */
export function useToast() {
  function toast(message, type = 'info', duration = 2200) {
    const opts = { duration }
    if (type === 'success') return sonner.success(message, opts)
    if (type === 'error') return sonner.error(message, opts)
    return sonner(message, opts)
  }
  return { toast, dismiss: (id) => sonner.dismiss(id) }
}
