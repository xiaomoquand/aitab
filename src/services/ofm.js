/* Our Free Model（本机 AI 网关）联动封装：
   - Electron 桌面壳内走主进程 IPC：工具箱启动（含开机自启）时主进程会自动拉起它，这里查询状态 / 手动启动
   - 浏览器 / vite dev 环境返回 { ok:false, reason:'web' }，不报错 */

export const OFM_BASE_URL = 'http://127.0.0.1:18900/v1'

export async function getOfmStatus() {
  if (typeof window !== 'undefined' && window.aitab?.getOfmStatus) {
    try {
      return await window.aitab.getOfmStatus()
    } catch (err) {
      return { ok: false, reason: 'error', message: String(err?.message || err) }
    }
  }
  return { ok: false, reason: 'web' }
}

export async function startOfm() {
  if (typeof window !== 'undefined' && window.aitab?.startOfm) {
    try {
      return await window.aitab.startOfm()
    } catch (err) {
      return { ok: false, reason: 'error', message: String(err?.message || err) }
    }
  }
  return { ok: false, reason: 'web' }
}
