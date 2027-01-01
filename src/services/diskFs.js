/**
 * 此电脑（磁盘浏览）前端服务：封装本地 fs 桥 /__fsbridge/*（vite.config.js fsBridgePlugin）。
 * 只读浏览：枚举磁盘与 U 盘、列目录、取文件原始内容 URL；不提供任何写入能力。
 */

const EXT_TYPE = {
  doc: ['doc', 'docx', 'rtf', 'odt', 'wps', 'dot', 'pages'],
  pdf: ['pdf'],
  sheet: ['xls', 'xlsx', 'csv', 'ods', 'et'],
  ppt: ['ppt', 'pptx', 'dps', 'key'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'heic', 'tif', 'tiff'],
  video: ['mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v', 'wmv', 'flv', 'ts'],
  audio: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'wma'],
  zip: ['zip', 'rar', '7z', 'tar', 'gz', 'cab'],
  text: ['txt', 'md', 'log', 'json', 'srt', 'vtt', 'ini', 'xml', 'yml', 'yaml', 'html', 'htm', 'js', 'css', 'py', 'java', 'c', 'cpp'],
}

const DRIVE_TYPE_LABEL = {
  0: '未知磁盘',
  2: 'U 盘 / 移动磁盘',
  3: '本地磁盘',
  4: '网络磁盘',
  5: '光盘驱动器',
  6: 'RAM 磁盘',
}

function extOf(name = '') {
  const idx = name.lastIndexOf('.')
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : ''
}

/** 文件名 → 资料库同款类型键（复用 getTypeMeta 的图标 / 色板） */
export function extTypeOf(name = '') {
  const ext = extOf(name)
  for (const [type, list] of Object.entries(EXT_TYPE)) {
    if (list.includes(ext)) return type
  }
  return 'other'
}

export function driveTypeLabel(t) {
  return DRIVE_TYPE_LABEL[Number(t)] || '磁盘'
}

export function rawUrl(path) {
  return '/__fsbridge/raw?path=' + encodeURIComponent(path)
}

export function dateText(ms) {
  if (!ms) return '—'
  const d = new Date(ms)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

async function getJson(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' })
    const data = await r.json()
    if (!r.ok || !data?.ok) throw new Error(data?.error || '读取失败')
    return data
  } catch (e) {
    if (e instanceof TypeError) throw new Error('本地桥不可用（需要 npm run dev 本地服务）')
    throw e
  }
}

/** 枚举磁盘：[{ letter, type, volume, size, free }] */
export async function listDrives() {
  return getJson('/__fsbridge/drives')
}

/** 列目录：{ ok, path, entries:[{ name, path, isDir, size, mtimeMs }] } */
export async function listDir(path) {
  return getJson('/__fsbridge/ls?path=' + encodeURIComponent(path))
}

/** 索引本机桌面：{ ok, path, entries:[{ name, path, isDir, size, mtimeMs, count? }], missing? }，目录在前 */
export async function listDesktop() {
  return getJson('/__fsbridge/desktop')
}
