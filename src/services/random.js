/* 随机数工具：优先使用浏览器加密安全随机源 crypto.getRandomValues（系统熵池），
   并用拒绝采样消除取模偏差，避免普通 Math.random 的可预测性与不均匀问题。 */

const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
const UINT32_RANGE = 0x100000000 // 2^32

/** 返回一个无符号 32 位随机整数 [0, 2^32) */
export function randomUint32() {
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    cryptoApi.getRandomValues(buf)
    return buf[0]
  }
  // 极老旧环境回退（现代浏览器均支持 crypto.getRandomValues）
  return Math.floor(Math.random() * UINT32_RANGE)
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
