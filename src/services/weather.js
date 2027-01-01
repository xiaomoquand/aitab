import { useSettings } from '../composables/useSettings.js'

const { settings } = useSettings()

/**
 * 和风天气 QWeather 接口接入（依据官方文档 https://dev.qweather.com/docs/start/ 实现）：
 * - 使用开发者独立的 API Host（https://xxxx.qweatherapi.com），不再使用已逐步停用的公共旧域名
 * - 支持官方推荐的 JWT（Ed25519 签名，Authorization: Bearer）与 API Key（X-QW-Api-Key 请求头）两种方式
 * - 严格遵守文档：两种认证方式不同时使用；JWT 的 Header 不含 typ，Payload 仅含 iss/sub/iat/exp
 * - 接口路径：GeoAPI /geo/v2/city/lookup、实时天气 /weather/v1/current/{lat}/{lon}、逐天预报 /weather/v1/daily/{lat}/{lon}
 * - 仅对天气数据做短时（10 分钟）缓存；GeoAPI 城市列表不做本地持久化缓存（遵循文档版权限制）
 */

const WMO_MAP = {
  0: { text: '晴', icon: 'sun' },
  1: { text: '大致晴朗', icon: 'cloud-sun' },
  2: { text: '局部多云', icon: 'cloud-sun' },
  3: { text: '阴', icon: 'cloud' },
  45: { text: '雾', icon: 'cloud-fog' },
  48: { text: '雾凇', icon: 'cloud-fog' },
  51: { text: '小毛毛雨', icon: 'light-rain' },
  53: { text: '毛毛雨', icon: 'light-rain' },
  55: { text: '大毛毛雨', icon: 'cloud-rain' },
  56: { text: '冻毛毛雨', icon: 'cloud-rain' },
  57: { text: '冻毛毛雨', icon: 'cloud-rain' },
  61: { text: '小雨', icon: 'light-rain' },
  63: { text: '中雨', icon: 'cloud-rain' },
  65: { text: '大雨', icon: 'cloud-rain' },
  66: { text: '冻雨', icon: 'cloud-rain' },
  67: { text: '强冻雨', icon: 'cloud-rain' },
  71: { text: '小雪', icon: 'cloud-snow' },
  73: { text: '中雪', icon: 'cloud-snow' },
  75: { text: '大雪', icon: 'cloud-snow' },
  77: { text: '雪粒', icon: 'cloud-snow' },
  80: { text: '小阵雨', icon: 'light-rain' },
  81: { text: '阵雨', icon: 'cloud-rain' },
  82: { text: '强阵雨', icon: 'cloud-rain' },
  85: { text: '阵雪', icon: 'cloud-snow' },
  86: { text: '强阵雪', icon: 'cloud-snow' },
  95: { text: '雷阵雨', icon: 'cloud-lightning' },
  96: { text: '雷雨伴冰雹', icon: 'cloud-lightning' },
  99: { text: '强雷雨', icon: 'cloud-lightning' },
}

const CACHE_PREFIX = 'aitab-weather-cache:'
export const WEATHER_REFRESH_INTERVAL = 15 * 60 * 1000 // 默认 15 分钟刷新一次
const TTL = WEATHER_REFRESH_INTERVAL

/** 主页天气卡「未来一段时间降水概率」的统计时长（小时） */
export const RAIN_POP_HOURS = 6

/* 逐小时降水概率统一成 0–100 的整数（和风 / Open-Meteo 都可能给 0–1 或 0–100） */
function probabilityPct(v) {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(Math.min(100, n <= 1 ? n * 100 : n))
}

/* 取接下来 count 小时里的最大降水概率；整段没有概率字段时返回 null（界面据此隐藏该行） */
function maxPopNextHours(hours, count = RAIN_POP_HOURS) {
  if (!Array.isArray(hours) || !hours.length) return null
  let seen = false
  let max = 0
  for (const h of hours.slice(0, count)) {
    const p = h?.precipitation?.probability
    if (p === undefined || p === null) continue
    seen = true
    max = Math.max(max, probabilityPct(p))
  }
  return seen ? max : null
}

export function wmoInfo(code) {
  return WMO_MAP[code] || { text: '多云', icon: 'cloud-sun' }
}

/** 和风天气现象代码（100-999）映射到本地图标 */
export function qweatherIcon(code) {
  const n = Number(code)
  if (n === 100 || n === 900) return 'sun'
  // 夜间天气现象（150 晴 / 151 多云 / 152 少云 / 153 晴间多云）统一走夜间图标
  if (n >= 150 && n <= 153) return 'moon'
  if (n === 104) return 'cloud'
  if (n === 901) return 'wind'
  if (n >= 200 && n < 300) return 'wind'
  if ([301, 302, 303, 304].includes(n)) return 'cloud-lightning'
  // 小雨类（305 小雨 / 309 毛毛雨 / 314 小到中雨 / 350 阵雨）用轻雨图标，其余降雨用大雨图标
  if (n >= 300 && n < 400) return [305, 309, 314, 350].includes(n) ? 'light-rain' : 'cloud-rain'
  if (n >= 400 && n < 500) return 'cloud-snow'
  if (n >= 500 && n < 600) return 'cloud-fog'
  return 'cloud-sun'
}

export function normalizeApiHost(host) {
  let h = String(host || '').trim().replace(/\/+$/, '')
  if (!h) return ''
  if (!/^https?:\/\//i.test(h)) h = 'https://' + h
  return h
}

export function isQWeatherConfigured(w = settings.weather) {
  if (!normalizeApiHost(w.apiHost)) return false
  if (w.authType === 'jwt') {
    const j = w.jwt || {}
    return Boolean(j.kid?.trim() && j.iss?.trim() && j.sub?.trim() && j.privateKey?.includes('PRIVATE KEY') || (j.kid?.trim() && j.iss?.trim() && j.sub?.trim() && j.privateKey?.trim().length > 40))
  }
  return Boolean(w.apiKey?.trim())
}

function pemToArrayBuffer(pem) {
  const b64 = String(pem || '').replace(/-----BEGIN [^-]+-----/g, '').replace(/-----END [^-]+-----/g, '').replace(/\s+/g, '')
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

function bufToB64Url(buf) {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function strToB64Url(str) {
  return bufToB64Url(new TextEncoder().encode(str))
}

let jwtCache = { key: '', token: '', exp: 0 }

async function createQWeatherJwt(jwtCfg) {
  const { kid = '', iss = '', sub = '', privateKey = '' } = jwtCfg || {}
  if (!kid.trim() || !iss.trim() || !sub.trim() || !privateKey.trim()) {
    throw new Error('JWT 认证信息不完整：请填写凭据 ID(kid)、开发者 ID(iss)、项目 ID(sub) 与 Ed25519 私钥')
  }
  const cacheKey = [kid, iss, sub, privateKey.length, privateKey.slice(-32)].join('|')
  const nowSec = Math.floor(Date.now() / 1000)
  if (jwtCache.token && jwtCache.key === cacheKey && jwtCache.exp - nowSec > 120) {
    return jwtCache.token
  }
  // 文档要求：Header 仅 alg 与 kid（typ 若包含须为 JWT，省略最稳妥）
  const header = { alg: 'EdDSA', kid: kid.trim() }
  // 文档要求：Payload 仅 iss（开发者ID）、sub（项目ID）、iat（提前 30 秒防时钟误差）、exp（最长 24h）
  const iat = nowSec - 30
  const exp = iat + 1800 // 30 分钟有效期
  const payload = { iss: iss.trim(), sub: sub.trim(), iat, exp }
  const signingInput = strToB64Url(JSON.stringify(header)) + '.' + strToB64Url(JSON.stringify(payload))

  let sigB64Url = ''
  if (window.crypto?.subtle?.importKey) {
    try {
      const keyData = pemToArrayBuffer(privateKey)
      const cryptoKey = await window.crypto.subtle.importKey('pkcs8', keyData, { name: 'Ed25519' }, false, ['sign'])
      const sig = await window.crypto.subtle.sign({ name: 'Ed25519' }, cryptoKey, new TextEncoder().encode(signingInput))
      sigB64Url = bufToB64Url(sig)
    } catch (e) {
      throw new Error('Ed25519 私钥解析或签名失败，请确认粘贴的是完整的 -----BEGIN PRIVATE KEY----- 格式私钥')
    }
  } else {
    // 局域网 http IP 访问等非安全上下文回退：交给本地同源 Vite 服务用 Node crypto 签名
    try {
      const r = await fetch('/__ai_relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ed25519Sign: { privateKeyPem: privateKey, signingInput } }),
      })
      const j = await r.json()
      if (!r.ok || !j.signature) throw new Error(j.error?.message || '签名服务返回错误')
      sigB64Url = j.signature
    } catch (e) {
      throw new Error('JWT 签名失败：当前为非安全上下文且本地签名服务不可用（' + (e?.message || '') + '）')
    }
  }
  const token = signingInput + '.' + sigB64Url
  jwtCache = { key: cacheKey, token, exp }
  return token
}

async function buildAuthHeaders(w = settings.weather) {
  if (w.authType === 'jwt') {
    const token = await createQWeatherJwt(w.jwt)
    return { Authorization: 'Bearer ' + token }
  }
  const key = (w.apiKey || '').trim()
  if (!key) throw new Error('请填写和风天气 API Key')
  return { 'X-QW-Api-Key': key }
}

function formatQWeatherError(status, bodyText) {
  let j = null
  try { j = JSON.parse(bodyText) } catch {}
  const detail = j?.error?.detail || ''
  const title = j?.error?.title || ''
  const invalid = Array.isArray(j?.error?.invalidParams) ? '（参数：' + j.error.invalidParams.join(', ') + '）' : ''
  if (status === 401 || j?.code === '401') {
    return '和风天气身份认证失败（401）：请检查 API Key 是否正确，或 JWT 的 kid/iss/sub 与上传的公钥是否匹配'
  }
  if (status === 403) {
    const s = (title + ' ' + bodyText).toUpperCase()
    if (s.includes('INVALID HOST')) return 'API Host 不正确（403 INVALID HOST）：请在和风控制台「设置」复制你的专属 API Host'
    if (s.includes('NO CREDIT') || s.includes('OVERDUE')) return '帐号可用额度不足或账单逾期（403）：请前往和风控制台充值或检查节省计划额度'
    if (s.includes('SECURITY')) return '触发凭据安全限制（403 SECURITY RESTRICTION）：请检查控制台凭据的 IP/域名白名单或 QPM 限制设置'
    if (s.includes('DEPRECATED')) return '当前接口版本已弃用（403 DEPRECATED）：本应用已使用新版 /weather/v1 接口，请检查凭据权限'
    return '和风天气请求被拒绝（403）' + (detail ? '：' + detail : title ? '：' + title : '，请检查凭据权限与额度')
  }
  if (status === 400) {
    return '和风天气请求参数无效（400）' + invalid + (detail ? '：' + detail : '，请检查经纬度或 Location ID')
  }
  if (status === 404 || j?.code === '404') {
    return '和风天气未找到对应资源或地点（404）' + (detail ? '：' + detail : '')
  }
  if (status === 429) {
    return '和风天气请求过于频繁或超出月度限额（429）：请稍后重试，避免持续请求触发风控'
  }
  if (j?.code && j.code !== '200') {
    return '和风天气接口返回状态码 ' + j.code + '（请查阅官方文档错误码说明）'
  }
  return detail || title || ('和风天气请求失败（HTTP ' + status + '）')
}

/** 带鉴权请求和风接口：优先浏览器直连，跨域(CORS)受限时自动回退同源 Vite 转发 */
async function qweatherGet(path, signal) {
  const host = normalizeApiHost(settings.weather.apiHost)
  if (!host) throw new Error('请先填写和风天气 API Host（控制台 → 设置中查看）')
  const headers = await buildAuthHeaders(settings.weather)
  const url = host + path
  let res = null
  try {
    res = await fetch(url, { method: 'GET', headers, signal })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    res = null
  }
  if (!res) {
    try {
      res = await fetch('/__ai_relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, method: 'GET', headers }),
        signal,
      })
    } catch (relayErr) {
      if (relayErr?.name === 'AbortError') throw relayErr
      throw new Error('无法连接和风天气服务器（网络异常，且本地代理不可用）')
    }
  }
  const text = await res.text()
  if (!res.ok) throw new Error(formatQWeatherError(res.status, text))
  let json
  try { json = JSON.parse(text) } catch { throw new Error('和风天气接口返回了非 JSON 数据，请检查 API Host 是否正确') }
  if (json.error || (json.code && json.code !== '200')) {
    throw new Error(formatQWeatherError(json.code ? Number(json.code) : 400, text))
  }
  return json
}

/** GeoAPI 城市搜索（实时查询，不持久化缓存 GeoAPI 数据以符合许可协议） */
export async function lookupQWeatherCities(query, signal) {
  const q = String(query || '').trim()
  if (!q) return []
  const params = new URLSearchParams({ location: q, number: '10', lang: 'zh' })
  // 纯文本城市名默认优先中国范围；经纬度反查不限国家
  if (!q.includes(',')) params.set('range', 'cn')
  const data = await qweatherGet('/geo/v2/city/lookup?' + params.toString(), signal)
  const list = Array.isArray(data.location) ? data.location : []
  return list.map((l) => ({
    id: l.id,
    city: l.name,
    fullName: [l.adm1, l.adm2, l.name].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · '),
    lat: Number(l.lat),
    lon: Number(l.lon),
    adm1: l.adm1,
    adm2: l.adm2,
    country: l.country,
  }))
}

/* ==================== 通用查询入口 ==================== */

export async function searchCities(name) {
  const provider = settings.weather.provider || 'qweather'
  if (provider === 'qweather' && isQWeatherConfigured()) {
    return await lookupQWeatherCities(name)
  }
  const url = 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(name) + '&count=8&language=zh&format=json'
  const res = await fetch(url)
  if (!res.ok) throw new Error('城市查询失败')
  const data = await res.json()
  return (data.results || []).map((hit) => ({
    id: String(hit.id || ''),
    city: hit.name,
    fullName: hit.admin1 && hit.admin1 !== hit.name ? hit.admin1 + ' · ' + hit.name : hit.name,
    lat: hit.latitude,
    lon: hit.longitude,
    adm1: hit.admin1,
    adm2: '',
  }))
}

export async function searchCity(cityName) {
  const list = await searchCities(cityName)
  if (!list.length) throw new Error('未找到城市「' + cityName + '」')
  return list[0]
}

/* ==================== 实时天气获取 ==================== */

function readCache(key) {
  try {
    const c = JSON.parse(localStorage.getItem(key) || 'null')
    if (c && Date.now() - c.ts < TTL) return c.data
  } catch {}
  return null
}
function writeCache(key, data) {
  try { localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data })) } catch {}
}

export function clearWeatherCache() {
  try {
    const keys = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(CACHE_PREFIX)) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
    return keys.length
  } catch { return 0 }
}

async function fetchQWeather({ city, lat, lon, signal }) {
  const lat2 = Number(Number(lat).toFixed(2))
  const lon2 = Number(Number(lon).toFixed(2))
  const host = normalizeApiHost(settings.weather.apiHost)
  const cacheKey = CACHE_PREFIX + 'qweather:' + host + ':' + lat2 + ',' + lon2
  const cached = readCache(cacheKey)
  if (cached) return cached

  const [cur, daily, hourly, warning] = await Promise.all([
    qweatherGet('/weather/v1/current/' + lat2 + '/' + lon2 + '?localTime=true&lang=zh', signal),
    qweatherGet('/weather/v1/daily/' + lat2 + '/' + lon2 + '?days=3&localTime=true&lang=zh', signal),
    // 逐小时预报仅用于「未来 6 小时降水概率」，接口未开通或失败时不影响实时天气
    qweatherGet('/weather/v1/hourly/' + lat2 + '/' + lon2 + '?hours=24&localTime=true&lang=zh', signal).catch((e) => {
      if (e?.name === 'AbortError') throw e
      return null
    }),
    // 天气预警（新版 v1 接口）：失败不影响实时天气展示
    qweatherGet('/weatheralert/v1/current/' + lat2 + '/' + lon2 + '?lang=zh', signal).catch((e) => {
      if (e?.name === 'AbortError') throw e
      return null
    }),
  ])

  const day0 = Array.isArray(daily.days) ? daily.days[0] : null
  const curTemp = Number(cur.temperature?.value ?? 0)
  const codeNum = Number(cur.condition?.code ?? 100)
  const humidityRaw = Number(cur.humidity ?? 0)
  const attributionUrls = cur.metadata?.attributions?.length
    ? cur.metadata.attributions
    : ['https://developer.qweather.com/attribution.html']

  const data = {
    city: city || '当前位置',
    fullName: city || '当前位置',
    lat: lat2,
    lon: lon2,
    temp: Math.round(curTemp),
    high: Math.round(Number(day0?.temperatureMax?.value ?? day0?.daytime?.temperatureMax?.value ?? curTemp)),
    low: Math.round(Number(day0?.temperatureMin?.value ?? day0?.daytime?.temperatureMin?.value ?? curTemp)),
    feels: Math.round(Number(cur.feelsLike?.value ?? curTemp)),
    humidity: Math.round(humidityRaw <= 1 ? humidityRaw * 100 : humidityRaw),
    wind: Math.round(Number(cur.wind?.speed?.value ?? 0)), // m/s
    windScale: cur.wind?.scale ?? null,
    precip: Number(cur.precipitation?.amount?.value ?? 0),
    pop6h: maxPopNextHours(hourly?.hours),
    // 生效中的官方天气预警（和风 v1 weatheralert 结构，首页天气卡直接消费）
    alerts: Array.isArray(warning?.alerts) ? warning.alerts : [],
    code: codeNum,
    text: cur.condition?.text || wmoInfo(codeNum).text,
    icon: qweatherIcon(codeNum),
    source: 'qweather',
    attrLinks: attributionUrls,
    attribution: '和风天气',
    updatedAt: Date.now(),
  }
  writeCache(cacheKey, data)
  return data
}

async function fetchOpenMeteo({ city, lat, lon, fallbackNote = '', signal }) {
  const key = CACHE_PREFIX + 'openmeteo:' + (city || '') + ':' + (lat || '') + ':' + (lon || '')
  const cached = readCache(key)
  if (cached) return cached

  let coords = { lat, lon, city, fullName: city }
  if (city && (!lat || !lon)) {
    const found = await searchOpenMeteoCity(city)
    coords = { lat: found.lat, lon: found.lon, city: found.city, fullName: found.fullName }
  }
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + coords.lat + '&longitude=' + coords.lon + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&hourly=precipitation_probability&timezone=auto&forecast_days=2'
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error('备用天气服务 Open-Meteo 暂时不可用')
  const j = await res.json()
  const cur = j.current || {}
  const daily = j.daily || {}
  const meta = wmoInfo(cur.weather_code)
  // 未来 6 小时降水概率：Open-Meteo 的 hourly 从当天 0 点起，按 current.time 找到当前小时再取 6 个
  let pop6h = null
  {
    const times = Array.isArray(j.hourly?.time) ? j.hourly.time : []
    const probs = Array.isArray(j.hourly?.precipitation_probability) ? j.hourly.precipitation_probability : []
    const curHour = String(cur.time || '').slice(0, 13)
    let start = curHour ? times.findIndex((t) => String(t).slice(0, 13) >= curHour) : 0
    if (start < 0) start = 0
    const seg = probs
      .slice(start, start + RAIN_POP_HOURS)
      .map((p) => (p === null || p === undefined ? null : Number(p)))
      .filter((p) => p !== null && Number.isFinite(p))
    if (seg.length) pop6h = Math.round(Math.max(...seg))
  }
  const data = {
    city: coords.city || city || '本地',
    fullName: coords.fullName || coords.city || city,
    lat: coords.lat,
    lon: coords.lon,
    temp: Math.round(cur.temperature_2m ?? 0),
    high: Math.round(daily.temperature_2m_max?.[0] ?? cur.temperature_2m ?? 0),
    low: Math.round(daily.temperature_2m_min?.[0] ?? cur.temperature_2m ?? 0),
    feels: Math.round(cur.apparent_temperature ?? cur.temperature_2m ?? 0),
    humidity: cur.relative_humidity_2m ?? 0,
    wind: Math.round(cur.wind_speed_10m ?? 0),
    pop6h,
    code: cur.weather_code ?? 0,
    text: meta.text,
    icon: meta.icon,
    source: 'openmeteo',
    attrLinks: ['https://open-meteo.com/'],
    attribution: 'Open-Meteo',
    fallbackNote,
    updatedAt: Date.now(),
  }
  writeCache(key, data)
  return data
}

async function searchOpenMeteoCity(cityName) {
  const url = 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(cityName) + '&count=1&language=zh&format=json'
  const res = await fetch(url)
  if (!res.ok) throw new Error('城市查询失败')
  const data = await res.json()
  const hit = data.results && data.results[0]
  if (!hit) throw new Error('未找到城市「' + cityName + '」')
  return {
    city: hit.name,
    fullName: hit.admin1 && hit.admin1 !== hit.name ? hit.admin1 + '·' + hit.name : hit.name,
    lat: hit.latitude,
    lon: hit.longitude,
  }
}

export async function fetchWeather({ city, locationId, lat, lon, force = false, signal } = {}) {
  const provider = settings.weather.provider || 'qweather'
  const cacheKey = provider === 'qweather'
    ? CACHE_PREFIX + 'qweather:' + normalizeApiHost(settings.weather.apiHost) + ':' + Number(Number(lat || settings.weather.lat).toFixed(2)) + ',' + Number(Number(lon || settings.weather.lon).toFixed(2))
    : CACHE_PREFIX + 'openmeteo:' + (city || '') + ':' + (lat || '') + ':' + (lon || '')
  if (force) {
    try {
      localStorage.removeItem(cacheKey)
      // 手动刷新时同时清掉降级缓存，否则会一直拿到上一次的降级结果与旧提示
      localStorage.removeItem(CACHE_PREFIX + 'openmeteo:' + (city || '') + ':' + (lat || '') + ':' + (lon || ''))
    } catch {}
  }

  if (provider === 'qweather') {
    if (!isQWeatherConfigured()) {
      return await fetchOpenMeteo({ city, lat: lat ?? settings.weather.lat, lon: lon ?? settings.weather.lon, fallbackNote: '和风天气凭据尚未配置完整，暂用 Open-Meteo 数据', signal })
    }
    try {
      return await fetchQWeather({ city, lat, lon, signal })
    } catch (e) {
      if (e?.name === 'AbortError') throw e
      // 和风凭据有效但请求失败（额度、Host 错误、网络抖动）时降级到免费源，避免主页天气直接空白
      return await fetchOpenMeteo({
        city,
        lat: lat ?? settings.weather.lat,
        lon: lon ?? settings.weather.lon,
        fallbackNote: '和风接口异常，已临时改用 Open-Meteo 数据：' + (e?.message || '未知错误'),
        signal,
      })
    }
  }
  return await fetchOpenMeteo({ city, lat, lon, signal })
}

/* ==================== 工具箱全量天气数据 ==================== */

let fullCache = { key: '', ts: 0, data: null }

/**
 * 拉取和风天气当前凭据可获取的全量气象数据：
 * 实时天气、10 天逐天预报、168 小时逐小时预报、空气质量、16 项生活指数、天气预警。
 * 除实时天气外，其余接口若个别权限受限会在 errors 中返回原因，不影响其它数据展示。
 */
export async function fetchWeatherFull({ city, lat, lon, force = false, signal } = {}) {
  const lat2 = Number(Number(lat ?? settings.weather.lat).toFixed(2))
  const lon2 = Number(Number(lon ?? settings.weather.lon).toFixed(2))
  const host = normalizeApiHost(settings.weather.apiHost)
  const cacheKey = [host, settings.weather.authType, lat2, lon2].join('|')
  if (!force && fullCache.data && fullCache.key === cacheKey && Date.now() - fullCache.ts < WEATHER_REFRESH_INTERVAL) {
    return fullCache.data
  }

  const tasks = [
    ['current', `实时天气`, () => qweatherGet(`/weather/v1/current/${lat2}/${lon2}?localTime=true&lang=zh`, signal)],
    ['daily', `逐天预报`, () => qweatherGet(`/weather/v1/daily/${lat2}/${lon2}?days=10&localTime=true&lang=zh`, signal)],
    ['hourly', `逐小时预报`, () => qweatherGet(`/weather/v1/hourly/${lat2}/${lon2}?hours=168&localTime=true&lang=zh`, signal)],
    ['airQuality', `空气质量`, () => qweatherGet(`/airquality/v1/current/${lat2}/${lon2}?lang=zh`, signal)],
    ['indices', `生活指数`, () => qweatherGet(`/v7/indices/1d?type=0&location=${lon2},${lat2}&lang=zh`, signal)],
    ['weatherAlert', `天气预警`, () => qweatherGet(`/weatheralert/v1/current/${lat2}/${lon2}?lang=zh`, signal)],
  ]
  const settled = await Promise.allSettled(tasks.map((t) => t[2]()))
  const errors = {}
  const raw = {}
  settled.forEach((r, i) => {
    const key = tasks[i][0]
    if (r.status === 'fulfilled') raw[key] = r.value
    else errors[key] = r.reason?.message || String(r.reason)
  })
  if (!raw.current) {
    throw new Error(errors.current || '实时天气接口请求失败')
  }

  const cur = raw.current
  const day0 = raw.daily?.days?.[0] || null
  const curTemp = Number(cur.temperature?.value ?? 0)
  const codeNum = Number(cur.condition?.code ?? 100)
  const humidityRaw = Number(cur.humidity ?? 0)
  const aqiIdx = raw.airQuality?.indexes?.find((i) => i.code === 'cn-mee') || raw.airQuality?.indexes?.[0] || null
  const attributionUrls = cur.metadata?.attributions?.length
    ? cur.metadata.attributions
    : ['https://developer.qweather.com/attribution.html']

  const summary = {
    city: city || settings.weather.city || '当前位置',
    fullName: city || settings.weather.city || '当前位置',
    lat: lat2,
    lon: lon2,
    temp: Math.round(curTemp),
    high: Math.round(Number(day0?.temperatureMax?.value ?? curTemp)),
    low: Math.round(Number(day0?.temperatureMin?.value ?? curTemp)),
    feels: Math.round(Number(cur.feelsLike?.value ?? curTemp)),
    humidity: Math.round(humidityRaw <= 1 ? humidityRaw * 100 : humidityRaw),
    wind: Number(cur.wind?.speed?.value ?? 0),
    windScale: cur.wind?.scale ?? null,
    precip: Number(cur.precipitation?.amount?.value ?? 0),
    pop6h: maxPopNextHours(raw.hourly?.hours),
    alerts: raw.weatherAlert?.alerts || [],
    code: codeNum,
    text: cur.condition?.text || wmoInfo(codeNum).text,
    icon: qweatherIcon(codeNum),
    source: 'qweather',
    attrLinks: attributionUrls,
    attribution: '和风天气',
    updatedAt: Date.now(),
  }

  // 同步刷新主页天气缓存，使主页小组件共享最新数据
  writeCache(CACHE_PREFIX + 'qweather:' + host + ':' + lat2 + ',' + lon2, summary)

  const data = {
    ...summary,
    validTime: cur.validTime || '',
    aqi: aqiIdx?.aqi ?? null,
    aqiCategory: aqiIdx?.category || '',
    current: cur,
    daily: raw.daily?.days || [],
    hourly: raw.hourly?.hours || [],
    airQuality: raw.airQuality || null,
    indices: raw.indices?.daily || [],
    indicesUpdateTime: raw.indices?.updateTime || '',
    indicesLink: raw.indices?.fxLink || '',
    alertMeta: raw.weatherAlert?.metadata || null,
    errors,
    raw,
  }
  fullCache = { key: cacheKey, ts: Date.now(), data }
  return data
}

/** 测试和风天气接口配置是否可用（强制绕过缓存） */
export async function testQWeatherConnection({ signal } = {}) {
  if (!normalizeApiHost(settings.weather.apiHost)) throw new Error('请填写 API Host（和风控制台 → 设置 中查看）')
  if (!isQWeatherConfigured()) {
    throw new Error(settings.weather.authType === 'jwt' ? '请完整填写 JWT 所需的 kid、iss、sub 与私钥' : '请填写 API Key')
  }
  const start = performance.now()
  // 1) 验证 GeoAPI 城市搜索与鉴权
  const cities = await lookupQWeatherCities(settings.weather.city || '北京', signal)
  if (!cities.length) throw new Error('GeoAPI 未返回城市结果，请检查网络或账号权限')
  const target = cities[0]
  // 2) 直接调用实时天气与每日预报接口验证新接口权限（不走缓存）
  const lat2 = Number(Number(target.lat).toFixed(2))
  const lon2 = Number(Number(target.lon).toFixed(2))
  const cur = await qweatherGet('/weather/v1/current/' + lat2 + '/' + lon2 + '?localTime=true&lang=zh', signal)
  clearWeatherCache() // 清除旧缓存，让主页立即拉取最新数据
  return {
    ok: true,
    latencyMs: Math.round(performance.now() - start),
    city: target.city,
    fullName: target.fullName,
    temp: Math.round(cur.temperature?.value ?? 0),
    text: cur.condition?.text || '',
    humidity: Math.round(Number(cur.humidity ?? 0) * 100),
    host: normalizeApiHost(settings.weather.apiHost),
    authType: settings.weather.authType,
  }
}

/** 在浏览器本地生成 Ed25519 密钥对（遵循文档 PEM 格式），公钥用于上传到和风控制台 */
export async function generateEd25519KeyPair() {
  if (!window.crypto?.subtle?.generateKey) throw new Error('当前环境不支持浏览器加密接口（请通过 localhost 或 HTTPS 访问）')
  const k = await window.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])
  const p8 = await window.crypto.subtle.exportKey('pkcs8', k.privateKey)
  const spki = await window.crypto.subtle.exportKey('spki', k.publicKey)
  const toPem = (buf, label) => {
    const bytes = new Uint8Array(buf)
    let bin = ''
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
    const b64 = btoa(bin)
    return '-----BEGIN ' + label + '-----\n' + (b64.match(/.{1,64}/g) || []).join('\n') + '\n-----END ' + label + '-----'
  }
  return { privateKey: toPem(p8, 'PRIVATE KEY'), publicKey: toPem(spki, 'PUBLIC KEY') }
}
