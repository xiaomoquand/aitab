import { watch, onBeforeUnmount } from 'vue'

export function useFullscreenEsc(fullscreenRef, exitFn) {
  function onKeydown(e) {
    if (e.key === 'Escape' && fullscreenRef.value) {
      e.preventDefault()
      e.stopPropagation()
      exitFn()
    }
  }
  watch(fullscreenRef, (val) => {
    if (val) window.addEventListener('keydown', onKeydown, true)
    else window.removeEventListener('keydown', onKeydown, true)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown, true)
  })
}
