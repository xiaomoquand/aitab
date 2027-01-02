/**
 * 桌宠（小黑）深度融合服务：放射菜单动作通道 + 宿主状态 / 控制 + 气泡指令。
 *
 * - 动作通道：小黑桌宠补丁（xh_touch/toolbox_menu.js）点击「文件 / AI / 工具箱 / 快捷抽号」后
 *   POST /__petwake/action 写入 action 与自增 actionSeq；工具箱轮询 /__petwake/state，
 *   发现 actionSeq 变大即触发 onAction(action)。首次拿到状态时只记录基线序号，避免刷新页面后重放。
 * - 宿主控制：桌面版优先走 preload（window.aitab.petStatus / petControl），浏览器 / 开发版回退到
 *   HTTP 桥 /__petwake/pet（开发版无主进程托管时返回 desktop-only）。
 * - 气泡指令：POST /__petwake/cmd {cmd:'say'}，由桌宠渲染端 pet_control.js 轮询执行 Bubble.say。
 */
export function startPetActionPolling(onAction, { interval = 600 } = {}) {
  let timer = 0
  let stopped = false
  let busy = false
  let lastSeq = null

  async function tick() {
    if (stopped || busy) return
    busy = true
    try {
      const r = await fetch('/__petwake/state', { cache: 'no-store' })
      if (r.ok) {
        const s = await r.json()
        if (s && s.ok) {
          const seq = Number(s.actionSeq) || 0
          if (lastSeq === null) {
            lastSeq = seq
          } else if (seq > lastSeq) {
            lastSeq = seq
            if (s.action) {
              try { onAction(s.action, s) } catch (e) { console.error(e) }
            }
          }
        }
      }
    } catch {}
    busy = false
  }

  timer = setInterval(tick, interval)
  tick()
  return () => {
    stopped = true
    clearInterval(timer)
  }
}

const PET_FALLBACK = { supported: false, running: false, enabled: false, pid: 0, reason: 'unavailable' }

/** 查询桌宠宿主状态：{ supported, running, pid, enabled, exe, lastError, patch, reason } */
export async function getPetStatus() {
  try {
    if (typeof window !== 'undefined' && window.aitab?.petStatus) {
      const r = await window.aitab.petStatus()
      if (r && r.pet) return r.pet
    }
  } catch {}
  try {
    const r = await fetch('/__petwake/pet?op=status', { cache: 'no-store' })
    if (r.ok) {
      const j = await r.json()
      if (j && j.pet) return j.pet
    }
  } catch {}
  return { ...PET_FALLBACK }
}

/** 控制桌宠宿主：op = status | start | stop | restart | enable | disable */
export async function petControl(op) {
  const action = String(op || '').trim().toLowerCase()
  try {
    if (typeof window !== 'undefined' && window.aitab?.petControl) {
      const r = await window.aitab.petControl(action)
      return { ok: Boolean(r?.ok), pet: r?.pet || null, error: r?.error || '' }
    }
  } catch (e) {
    return { ok: false, error: String(e?.message || e), pet: null }
  }
  try {
    const r = await fetch('/__petwake/pet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: action }),
      cache: 'no-store',
    })
    const j = await r.json().catch(() => ({}))
    return { ok: Boolean(j?.ok), pet: j?.pet || null, error: j?.error || j?.reason || '' }
  } catch (e) {
    return { ok: false, error: String(e?.message || e), pet: null }
  }
}

/** 让小黑说一句话（气泡字幕），最多 120 字，1–15 秒 */
export async function petSay(text, { seconds = 4, tone = '' } = {}) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!t) return { ok: false, error: 'empty-text' }
  const arg = { text: t, seconds: Math.min(15, Math.max(1, Number(seconds) || 4)) }
  if (tone) arg.tone = String(tone).slice(0, 16)
  try {
    const r = await fetch('/__petwake/cmd', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cmd: 'say', arg }),
      cache: 'no-store',
    })
    const j = await r.json().catch(() => ({}))
    return { ok: Boolean(j?.ok), queued: j?.queued || null, error: j?.error || '' }
  } catch (e) {
    return { ok: false, error: String(e?.message || e) }
  }
}

/** 订阅桌宠宿主状态变化（桌面版由主进程推送），返回取消函数 */
export function onPetChanged(cb) {
  try {
    if (typeof window !== 'undefined' && window.aitab?.onPetChanged) {
      window.aitab.onPetChanged(cb)
      return () => {}
    }
  } catch {}
  return () => {}
}
