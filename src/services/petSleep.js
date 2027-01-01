import { reactive } from 'vue'

/**
 * 息屏留宠（小黑桌宠联动）：
 * - enter：界面切入全黑息屏层，只剩桌面上的小黑（本地 vite 桥 /__petwake/arm 通知桌宠补丁）；
 * - 点桌面上的小黑 → 桌宠补丁打 /__petwake/wake → PetSleep 组件轮询到后 exit 唤醒界面；
 * - ESC / 点击黑屏任意处也可退出（兜底，避免没装桌宠时被锁死）。
 * 桥只在本地 `vite dev / preview` 下存在；静态部署时 arm/disarm 静默失败，交互兜底仍可用。
 */
export const petSleep = reactive({ active: false })

export async function enterPetSleep() {
  if (petSleep.active) return
  petSleep.active = true
  // requestFullscreen 必须在用户手势的瞬时激活窗口内调用，先于任何 await
  try { await document.documentElement.requestFullscreen?.() } catch {}
  try { await fetch('/__petwake/arm', { method: 'POST', cache: 'no-store' }) } catch {}
}

export async function exitPetSleep() {
  if (!petSleep.active) return
  petSleep.active = false
  try { await fetch('/__petwake/disarm', { method: 'POST', cache: 'no-store' }) } catch {}
  try { if (document.fullscreenElement) await document.exitFullscreen() } catch {}
}
