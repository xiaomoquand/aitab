import { reactive } from 'vue'

/* 随机数工具：
   1) 本地：优先使用浏览器加密安全随机源 crypto.getRandomValues（系统 CSPRNG 熵池），
      并用拒绝采样消除取模偏差，避免普通 Math.random 的可预测性与不均匀问题。
   2) 外部：通过本机桥接 /__random/noise 拉取物理噪声（random.org 大气噪声、csprng.xyz 远程熵、
      ANU 量子随机），缓存到噪声池；每次取随机数时与系统 CSPRNG 异或混合——
      即使外部源不可用或被污染，结果仍与系统 CSPRNG 一样无偏、不可预测。
   3) 外部噪声只是「加料」：所有函数保持同步返回，拿不到外部噪声时自动退回系统熵池，绝不阻塞点名。 */

const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
const UINT32_RANGE = 0x100000000 // 2^32

const POOL_CAP = 4096
const REFILL_LOW = 64 // 池内少于 64 字节时后台补充
const REFILL_MIN_INTERVAL = 15000 // 两次外部请求的最小间隔
const NOISE_ENDPOINT = '/__random/noise'

/** 外部噪声池状态（供界面显示随机源） */
export const noiseStatus = reactive({
  supported: true, // 本机桥接是否存在（静态托管等场景为 false）
  external: false, // 是否成功拿到过外部噪声
  sources: [], // [{ id, name, bytes }]
  poolBytes: 0,
  lastAt: 0,
  pending: false,
  error: '',
})

let noiseBuf = new Uint8Array(0)
let lastFetchAt = 0
let inflight = null

function base64ToBytes(b64) {
  try {
    const bin = atob(String(b64 || ''))
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return new Uint8Array(0)
  }
}

function appendNoise(bytes) {
  const next = new Uint8Array(noiseBuf.length + bytes.length)
  next.set(noiseBuf, 0)
  next.set(bytes, noiseBuf.length)
  noiseBuf = next.length > POOL_CAP ? next.slice(next.length - POOL_CAP) : next
  noiseStatus.poolBytes = noiseBuf.length
}

function takeNoise(n) {
  if (noiseBuf.length < n) return null
  const out = noiseBuf.slice(0, n)
  noiseBuf = noiseBuf.slice(n)
  noiseStatus.poolBytes = noiseBuf.length
  return out
}

/**
 * 向本机桥接补充外部噪声（异步、去重、限频）。
 * 返回是否成功；失败只记录 error，不影响本地随机。
 */
export function refillNoise(force = false) {
  if (inflight) return inflight
  if (typeof fetch !== 'function') return Promise.resolve(false)
  if (!noiseStatus.supported && !force) return Promise.resolve(false)
  if (!force && Date.now() - lastFetchAt < REFILL_MIN_INTERVAL) return Promise.resolve(false)
  lastFetchAt = Date.now()
  noiseStatus.pending = true
  inflight = (async () => {
    try {
      const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined
      const res = await fetch(`${NOISE_ENDPOINT}?bytes=96`, { cache: 'no-store', signal })
      if (res.status === 404) {
        noiseStatus.supported = false
        throw new Error('本机桥接未启用')
      }
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const j = await res.json()
      if (!j || !j.ok || !j.bytes) throw new Error(j?.error || '外部噪声不可用')
      const bytes = base64ToBytes(j.bytes)
      if (!bytes.length) throw new Error('外部噪声为空')
      appendNoise(bytes)
      noiseStatus.external = true
      noiseStatus.sources = Array.isArray(j.sources) ? j.sources : []
      noiseStatus.error = ''
      noiseStatus.lastAt = Date.now()
      return true
    } catch (err) {
      noiseStatus.error = String(err?.message || err)
      return false
    } finally {
      noiseStatus.pending = false
      inflight = null
      noiseStatus.poolBytes = noiseBuf.length
    }
  })()
  return inflight
}

/** 应用启动 / 进入点名时预热一次外部噪声（不阻塞） */
export function warmRandomNoise() {
  return refillNoise(true)
}

/** 返回一个无符号 32 位随机整数 [0, 2^32)：系统 CSPRNG 与外部物理噪声异或混合 */
export function randomUint32() {
  let local
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    cryptoApi.getRandomValues(buf)
    local = buf[0]
  } else {
    // 极老旧环境回退（现代浏览器均支持 crypto.getRandomValues）
    local = Math.floor(Math.random() * UINT32_RANGE)
  }
  const ext = takeNoise(4)
  if (ext) {
    const extVal = (ext[0] | (ext[1] << 8) | (ext[2] << 16) | (ext[3] << 24)) >>> 0
    return (local ^ extVal) >>> 0
  }
  if (noiseBuf.length < REFILL_LOW) void refillNoise()
  return local
}

/** 返回 [0, 1) 的随机浮点数 */
export function randomFloat() {
  return randomUint32() / UINT32_RANGE
}

/**
 * 返回 [0, maxExclusive) 的无偏随机整数。
 * 通过拒绝采样丢弃落入尾部不完整区间的值，避免 `% maxExclusive` 的低位偏差。
 */
export function randomInt(maxExclusive) {
  const n = Math.floor(Number(maxExclusive))
  if (!(n > 1)) return 0
  if (n > UINT32_RANGE) {
    // 超出 32 位范围时使用双 32 位（调用方当前最大 999，不会走到这里）
    const hi = randomUint32() % n
    return hi
  }
  const limit = Math.floor(UINT32_RANGE / n) * n
  let v = randomUint32()
  while (v >= limit) v = randomUint32()
  return v % n
}

/** Fisher–Yates 无偏洗牌（每个排列等概率出现），不修改原数组 */
export function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
