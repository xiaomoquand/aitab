/**
 * 桌宠宿主（小黑桌宠 · xiaohei-pet）：工具箱主进程统一托管桌宠子进程。
 *
 * 深度融合要点：
 * - 生命周期统一：随工具箱启动 / 退出，设置页可随时启动、停止、重新召唤；
 * - 补丁自动同步：工具箱自带的 xh_touch 注入补丁（resources/pet-patch 或开发目录
 *   reference/xiaohei-touch-patch）在每次拉起前与桌宠解包目录比对并增量覆盖，
 *   升级工具箱后无需再手动跑 apply-patch.mjs；
 * - 状态持久化：userData/pet-state.json 保存「随工具箱启动」开关；
 * - 环境变量 AITAB_PET=0 仍可临时禁用（不写盘），AITAB_PET_DIR / AITAB_PET_EXE 可指定路径。
 *
 * 注意：不修改桌宠 app.asar，只写 app.asar.unpacked 下的 xh_touch 与 koffi 加载器。
 */
import fs from 'node:fs'
import nodePath from 'node:path'
import { spawn as nodeSpawn, execFile as nodeExecFile } from 'node:child_process'

const PET_EXE = 'xiaohei-pet.exe'

function readJson(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

export function createPetHost({
  appPath = '',
  resourcesPath = '',
  exeDir = '',
  userDataDir = '',
  env = process.env,
  spawnImpl = nodeSpawn,
  execFileImpl = nodeExecFile,
  restartDelay = 400,
  onChange = null,
} = {}) {
  const forcedOff = String(env.AITAB_PET || '') === '0'
  const stateFile = userDataDir ? nodePath.join(userDataDir, 'pet-state.json') : ''
  const persisted = stateFile ? readJson(stateFile) : {}

  const state = {
    enabled: persisted.enabled === undefined ? true : Boolean(persisted.enabled),
    proc: null,
    exe: '',
    dir: '',
    pid: 0,
    startedAt: 0,
    lastExitAt: 0,
    lastExitCode: null,
    lastError: '',
    patch: null,
  }

  function notify() {
    try {
      if (typeof onChange === 'function') onChange(status())
    } catch {}
  }

  function persist() {
    if (!stateFile) return
    try {
      fs.mkdirSync(nodePath.dirname(stateFile), { recursive: true })
      fs.writeFileSync(stateFile, JSON.stringify({ enabled: state.enabled }, null, 2), 'utf8')
    } catch {}
  }

  /** 查找桌宠目录：环境变量 → resources/pet → exe 同目录 pet/ → 开发目录 pet/ → exe 同级 xiaohei-pet/ */
  function findPetDir() {
    const cands = []
    if (env.AITAB_PET_DIR) cands.push(String(env.AITAB_PET_DIR))
    if (env.AITAB_PET_EXE) cands.push(nodePath.dirname(String(env.AITAB_PET_EXE)))
    if (resourcesPath) cands.push(nodePath.join(resourcesPath, 'pet'))
    if (exeDir) cands.push(nodePath.join(exeDir, 'pet'))
    if (appPath) cands.push(nodePath.join(appPath, 'pet'))
    if (exeDir) cands.push(nodePath.join(exeDir, 'xiaohei-pet'))
    for (const dir of cands) {
      try {
        if (dir && fs.existsSync(nodePath.join(dir, PET_EXE))) return dir
      } catch {}
    }
    return ''
  }

  function findPetExe() {
    if (env.AITAB_PET_EXE) {
      try {
        if (fs.existsSync(String(env.AITAB_PET_EXE))) return String(env.AITAB_PET_EXE)
      } catch {}
    }
    const dir = findPetDir()
    return dir ? nodePath.join(dir, PET_EXE) : ''
  }

  /** 补丁来源目录：打包版 resources/pet-patch，开发版 reference/xiaohei-touch-patch */
  function findPatchSource() {
    const cands = []
    if (resourcesPath) cands.push(nodePath.join(resourcesPath, 'pet-patch'))
    if (appPath) cands.push(nodePath.join(appPath, 'reference', 'xiaohei-touch-patch'))
    for (const src of cands) {
      try {
        if (src && fs.existsSync(nodePath.join(src, 'xh_touch', 'install.js'))) return src
      } catch {}
    }
    return ''
  }

  /**
   * 增量同步注入补丁到桌宠解包目录。
   * 只在目标解包目录（app.asar.unpacked/node_modules）存在时写入；任一文件失败不阻断启动。
   */
  function ensurePatch(petDir = findPetDir()) {
    if (!petDir) return { ok: false, error: 'pet-dir-not-found', copied: 0, skipped: 0 }
    const src = findPatchSource()
    if (!src) return { ok: false, error: 'patch-source-not-found', copied: 0, skipped: 0 }
    const modulesDir = nodePath.join(petDir, 'resources', 'app.asar.unpacked', 'node_modules')
    if (!fs.existsSync(modulesDir)) return { ok: false, error: 'unpacked-dir-not-found', copied: 0, skipped: 0 }
    let copied = 0
    let skipped = 0
    let error = ''
    try {
      const srcXh = nodePath.join(src, 'xh_touch')
      const dstXh = nodePath.join(modulesDir, 'xh_touch')
      fs.mkdirSync(dstXh, { recursive: true })
      for (const name of fs.readdirSync(srcXh)) {
        const from = nodePath.join(srcXh, name)
        const to = nodePath.join(dstXh, name)
        try {
          if (!fs.statSync(from).isFile()) continue
          const next = fs.readFileSync(from)
          let same = false
          try { same = fs.readFileSync(to).equals(next) } catch {}
          if (same) { skipped += 1; continue }
          fs.writeFileSync(to, next)
          copied += 1
        } catch (e) {
          error = String(e?.message || e)
        }
      }
      // koffi 加载器（仅当目标已解包 koffi 时同步，不改动 app.asar）
      const loaderFrom = nodePath.join(src, 'koffi-loader', 'index.js')
      const loaderDir = nodePath.join(modulesDir, '@koromix', 'koffi-win32-x64')
      if (fs.existsSync(loaderFrom) && fs.existsSync(nodePath.join(loaderDir, 'win32_x64'))) {
        try {
          const next = fs.readFileSync(loaderFrom)
          let same = false
          try { same = fs.readFileSync(nodePath.join(loaderDir, 'index.js')).equals(next) } catch {}
          if (same) skipped += 1
          else { fs.writeFileSync(nodePath.join(loaderDir, 'index.js'), next); copied += 1 }
        } catch (e) {
          error = String(e?.message || e)
        }
      }
      const res = { ok: !error, copied, skipped, source: src, error }
      state.patch = res
      return res
    } catch (e) {
      const res = { ok: false, copied, skipped, source: src, error: String(e?.message || e) }
      state.patch = res
      return res
    }
  }

  function start() {
    if (forcedOff) return status()
    if (!state.enabled) return status()
    if (state.proc) return status()
    const exe = findPetExe()
    if (!exe) return status()
    const dir = nodePath.dirname(exe)
    state.exe = exe
    state.dir = dir
    state.lastError = ''
    try { ensurePatch(dir) } catch {}
    try {
      const child = spawnImpl(exe, [], {
        cwd: dir,
        stdio: 'ignore',
        windowsHide: false,
        env: { ...env, AITAB_PET_HOST: 'aitab' },
      })
      state.proc = child
      state.pid = Number(child?.pid) || 0
      state.startedAt = Date.now()
      state.lastExitCode = null
      if (child && typeof child.on === 'function') {
        child.on('exit', (code) => {
          if (state.proc === child) {
            state.proc = null
            state.pid = 0
            state.lastExitAt = Date.now()
            state.lastExitCode = code ?? null
            notify()
          }
        })
        child.on('error', (err) => {
          if (state.proc === child) {
            state.proc = null
            state.pid = 0
            state.lastExitAt = Date.now()
            state.lastError = String(err?.message || err)
            notify()
          }
        })
      }
      notify()
    } catch (err) {
      state.proc = null
      state.pid = 0
      state.lastError = String(err?.message || err)
      notify()
    }
    return status()
  }

  function stop() {
    const child = state.proc
    if (!child) return status()
    const pid = Number(child?.pid) || state.pid || 0
    state.proc = null
    state.pid = 0
    state.lastExitAt = Date.now()
    try {
      if (process.platform === 'win32' && pid > 0) {
        // 连同桌宠可能拉起的子进程一起结束
        execFileImpl('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }, () => {})
      } else if (typeof child.kill === 'function') {
        child.kill()
      }
    } catch {
      try { if (typeof child.kill === 'function') child.kill() } catch {}
    }
    notify()
    return status()
  }

  function restart() {
    stop()
    return new Promise((resolve) => {
      setTimeout(() => {
        start()
        resolve(status())
      }, Math.max(0, Number(restartDelay) || 0))
    })
  }

  function setEnabled(enabled) {
    state.enabled = Boolean(enabled)
    persist()
    if (state.enabled) start()
    else stop()
    notify()
    return status()
  }

  function status() {
    const exe = state.exe || findPetExe()
    return {
      supported: Boolean(exe),
      exe,
      dir: exe ? nodePath.dirname(exe) : '',
      enabled: !forcedOff && state.enabled,
      forcedOff,
      running: Boolean(state.proc),
      pid: state.pid || 0,
      startedAt: state.startedAt || 0,
      lastExitAt: state.lastExitAt || 0,
      lastExitCode: state.lastExitCode,
      lastError: state.lastError || '',
      patch: state.patch || null,
      reason: forcedOff ? 'env-off' : (!exe ? 'not-found' : ''),
    }
  }

  function dispose() {
    stop()
  }

  return { start, stop, restart, setEnabled, status, ensurePatch, findPetDir, findPetExe, dispose }
}
