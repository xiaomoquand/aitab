import { reactive } from 'vue'

let seq = 0
const state = reactive({ items: [] })

function dismiss(id) {
  const item = state.items.find((t) => t.id === id)
  if (!item) return
  item.leaving = true
  setTimeout(() => {
    const idx = state.items.findIndex((t) => t.id === id)
    if (idx > -1) state.items.splice(idx, 1)
  }, 280)
}

export function useToast() {
  function toast(message, type = 'info', duration = 2200) {
    const id = ++seq
    state.items.push({ id, message, type, leaving: false })
    setTimeout(() => dismiss(id), duration)
  }
  return {
    toastState: state,
    toast,
    dismiss,
  }
}
