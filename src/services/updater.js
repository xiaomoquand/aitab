/* 在线更新检查（仅提示，不自动下载）：
   - Electron 桌面壳内走主进程 IPC（读取 package.json build.publish 的 owner/repo，查 GitHub Releases）
   - 浏览器 / vite dev 环境直接跳过，不报错 */

export function isDesktop() {
  return typeof window !== 'undefined' && Boolean(window.aitab?.desktop)
}

export async function getAppVersion(fallback = '') {
  if (typeof window !== 'undefined' && window.aitab?.getAppInfo) {
    try {
      const info = await window.aitab.getAppInfo()
      if (info?.version) return info.version
    } catch {}
  }
  return fallback
}

export async function checkForUpdate() {
  if (typeof window !== 'undefined' && window.aitab?.checkUpdate) {
    try {
      return await window.aitab.checkUpdate()
    } catch (err) {
      return { ok: false, reason: 'error', message: String(err?.message || err) }
    }
  }
  return { ok: false, reason: 'web' }
}

export function openReleasePage(url) {
  if (!url) return
  if (typeof window !== 'undefined' && window.aitab?.openExternal) {
    window.aitab.openExternal(url)
    return
  }
  try { window.open(url, '_blank') } catch {}
}
