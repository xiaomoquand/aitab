import { watch, onBeforeUnmount } from 'vue'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'

let uid = 0

/**
 * 工具内全屏的 Escape 处理。
 * 接入浮层栈而不是自己监听 keydown：全屏一定晚于工具页/抽屉注册，
 * 因此天然位于栈顶，Escape 先退出全屏，不会误关底下的工具页。
 */
export function useFullscreenEsc(fullscreenRef, exitFn) {
  const id = `tool-fullscreen-${++uid}`

  watch(fullscreenRef, (val) => {
    if (val) registerOverlay({ id, close: exitFn })
    else unregisterOverlay(id)
  })

  onBeforeUnmount(() => unregisterOverlay(id))
}
