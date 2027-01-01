import { ref, computed } from 'vue'
let mammothPromise = null
function loadMammoth() {
  if (!mammothPromise) mammothPromise = import('mammoth').then((m) => m.default || m)
  return mammothPromise
}

const DB_NAME = 'aitab-files-db'
const DB_VERSION = 1
const STORE_NAME = 'items'

/* 瑞士风格：类型不靠颜色区分（单一信号色只留给主操作），统一墨色底 + 纸色图标 */
const INK_TILE = 'var(--ink)'
export const FILE_TYPE_META = {
  folder: { icon: 'folder', color: INK_TILE, label: '文件夹' },
  doc: { icon: 'file-doc', color: INK_TILE, label: '文档' },
  pdf: { icon: 'file-doc', color: INK_TILE, label: 'PDF' },
  sheet: { icon: 'file-doc', color: INK_TILE, label: '表格' },
  image: { icon: 'file-image', color: INK_TILE, label: '图片' },
  video: { icon: 'file-video', color: INK_TILE, label: '视频' },
  audio: { icon: 'file-audio', color: INK_TILE, label: '音频' },
  zip: { icon: 'file-zip', color: INK_TILE, label: '压缩包' },
  text: { icon: 'file-doc', color: INK_TILE, label: '文本' },
  ppt: { icon: 'file-doc', color: INK_TILE, label: '演示文稿' },
}

export function getTypeMeta(itemOrType) {
  if (!itemOrType) return FILE_TYPE_META.doc
  if (typeof itemOrType === 'object') {
    if (itemOrType.isFolder) return FILE_TYPE_META.folder
    return FILE_TYPE_META[itemOrType.type] || FILE_TYPE_META.doc
  }
  return FILE_TYPE_META[itemOrType] || FILE_TYPE_META.doc
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  const val = n / Math.pow(1024, i)
  if (i === 0) return Math.round(val) + ' B'
  const rounded = val >= 100 ? String(Math.round(val)) : val.toFixed(1).replace(/\.0$/, '')
  return rounded + ' ' + units[i]
}

function todayStr(ts = Date.now()) {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return d.getFullYear() + '-' + m + '-' + day
}

function uid(prefix = 'it') {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return prefix + '-' + globalThis.crypto.randomUUID()
  }
  return prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10)
}

function extOf(name = '') {
  const idx = name.lastIndexOf('.')
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : ''
}

export function detectFileType(file) {
  const name = (file && file.name) || ''
  const mime = (file && file.type) || ''
  const ext = extOf(name)
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf'
  if (['xls', 'xlsx', 'csv'].includes(ext) || mime.includes('spreadsheet') || mime.includes('excel')) return 'sheet'
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'avif', 'ico'].includes(ext) || mime.startsWith('image/')) return 'image'
  if (['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v'].includes(ext) || mime.startsWith('video/')) return 'video'
  if (['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac'].includes(ext) || mime.startsWith('audio/')) return 'audio'
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'zip'
  if (['ppt', 'pptx'].includes(ext) || mime.includes('presentationml')) return 'ppt'
  if (['doc', 'docx'].includes(ext) || mime === 'application/msword' || mime.includes('wordprocessingml')) return 'doc'
  if (['txt', 'md', 'json', 'log'].includes(ext) || mime.startsWith('text/') || mime === 'application/json') return 'text'
  return 'doc'
}

/* ---------------- IndexedDB 原生 Promise 封装 ---------------- */
let dbPromise = null
function openDB() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('当前环境不支持 IndexedDB'))
    const req = globalThis.indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbPromise = null
      reject(req.error || new Error('IndexedDB 打开失败'))
    }
  })
  return dbPromise
}

async function idbGetAll() {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => reject(req.error)
  })
}

async function idbPutMany(records) {
  if (!records.length) return
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    records.forEach((r) => store.put(r))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 写入失败'))
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务中止'))
  })
}

async function idbDeleteMany(ids) {
  if (!ids.length) return
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    ids.forEach((id) => store.delete(id))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 删除失败'))
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 删除中止'))
  })
}

/* ---------------- 模块级共享状态 ---------------- */
const items = ref([])
const ready = ref(false)
let initPromise = null
const urlCache = new Map()
const textCache = new Map()


function revokeUrlsFor(id) {
  for (const key of Array.from(urlCache.keys())) {
    if (key.startsWith(id + ':')) {
      try { URL.revokeObjectURL(urlCache.get(key)) } catch {}
      urlCache.delete(key)
    }
  }
  for (const key of Array.from(textCache.keys())) {
    if (key.startsWith(id + ':')) textCache.delete(key)
  }
}

export function revokeAllUrls() {
  for (const url of urlCache.values()) {
    try { URL.revokeObjectURL(url) } catch {}
  }
  urlCache.clear()
}

function findItem(id) {
  return items.value.find((it) => it.id === id) || null
}

function childrenOf(parentId = 'root') {
  const folders = []
  const files = []
  for (const it of items.value) {
    if (it.parentId !== parentId) continue
    if (it.isFolder) {
      let count = 0
      for (const c of items.value) if (c.parentId === it.id) count++
      folders.push({ ...it, count })
    } else {
      files.push(it)
    }
  }
  folders.sort((a, b) => a.createdAt - b.createdAt)
  files.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
  return { folders, files }
}

function pathOf(id = 'root') {
  if (!id || id === 'root') return '我的文件'
  const names = []
  const seen = new Set()
  let cur = findItem(id)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    names.push(cur.name)
    if (!cur.parentId || cur.parentId === 'root') break
    cur = findItem(cur.parentId)
  }
  return ['我的文件', ...names.reverse()].join(' / ')
}

async function init() {
  if (initPromise) return initPromise
  initPromise = (async () => {
    try {
      let all = await idbGetAll()
      // 清除早期版本注入的演示数据（课件资料 / 作业收集等种子记录），只保留用户真实上传的文件
      const staleSeeds = all.filter((it) => it.isSeed).map((it) => it.id)
      if (staleSeeds.length) {
        await idbDeleteMany(staleSeeds)
        all = await idbGetAll()
      }
      items.value = all
    } catch (err) {
      console.error('[fileStore] 初始化失败：', err)
    } finally {
      ready.value = true
    }
  })().catch((err) => {
    initPromise = null
    ready.value = true
    throw err
  })
  return initPromise
}

async function uploadFiles(fileList, parentId = 'root') {
  const files = Array.from(fileList || [])
  const now = Date.now()
  const date = todayStr(now)
  const added = files.map((file, idx) => ({
    id: uid('f'),
    parentId,
    isFolder: false,
    name: file.name || '未命名文件 ' + (idx + 1),
    type: detectFileType(file),
    sizeBytes: file.size || 0,
    mime: file.type || '',
    blob: file,
    starred: false,
    isSeed: false,
    createdAt: now + idx,
    updatedAt: now + idx,
    date,
  }))
  await idbPutMany(added)
  items.value = [...items.value, ...added]
  return added
}

async function createFolder(name, parentId = 'root') {
  const clean = String(name || '').trim()
  if (!clean) throw new Error('文件夹名称不能为空')
  const now = Date.now()
  const record = {
    id: uid('folder'),
    parentId,
    isFolder: true,
    name: clean,
    sizeBytes: 0,
    mime: '',
    starred: false,
    isSeed: false,
    createdAt: now,
    updatedAt: now,
    date: todayStr(now),
  }
  await idbPutMany([record])
  items.value = [...items.value, record]
  return record
}

async function renameItem(id, newName) {
  const item = findItem(id)
  const clean = String(newName || '').trim()
  if (!item || !clean) return null
  let finalName = clean
  if (!item.isFolder) {
    const dot = item.name.lastIndexOf('.')
    const origExt = dot > 0 ? item.name.slice(dot) : ''
    const hasExt = /\.[A-Za-z0-9]{1,10}$/.test(clean)
    if (origExt && !hasExt) finalName = clean + origExt
  }
  if (finalName === item.name) return item
  const updated = { ...item, name: finalName, updatedAt: Date.now(), date: todayStr() }
  await idbPutMany([updated])
  revokeUrlsFor(id)
  items.value = items.value.map((it) => (it.id === id ? updated : it))
  return updated
}

function getDescendantIds(folderId) {
  const result = new Set()
  const queue = [folderId]
  while (queue.length) {
    const cur = queue.shift()
    for (const it of items.value) {
      if (it.parentId === cur && !result.has(it.id)) {
        result.add(it.id)
        if (it.isFolder) queue.push(it.id)
      }
    }
  }
  return result
}

async function moveItem(id, targetFolderId = 'root') {
  const item = findItem(id)
  const targetId = targetFolderId || 'root'
  if (!item || id === targetId) return false
  if (item.parentId === targetId) return false
  if (targetId !== 'root') {
    const target = findItem(targetId)
    if (!target || !target.isFolder) return false
  }
  if (item.isFolder) {
    const descendants = getDescendantIds(id)
    if (descendants.has(targetId)) return false
  }
  const updated = { ...item, parentId: targetId, updatedAt: Date.now() }
  await idbPutMany([updated])
  items.value = items.value.map((it) => (it.id === id ? updated : it))
  return true
}

async function deleteItems(ids = []) {
  const removeSet = new Set(ids)
  for (const id of Array.from(removeSet)) {
    for (const desc of getDescendantIds(id)) removeSet.add(desc)
  }
  const list = Array.from(removeSet)
  if (!list.length) return
  await idbDeleteMany(list)
  list.forEach(revokeUrlsFor)
  items.value = items.value.filter((it) => !removeSet.has(it.id))
}

async function toggleStar(id) {
  const item = findItem(id)
  if (!item) return
  const updated = { ...item, starred: !item.starred }
  await idbPutMany([updated])
  items.value = items.value.map((it) => (it.id === id ? updated : it))
  return updated.starred
}

function getObjectUrl(item) {
  if (!item) return ''
  const key = item.id + ':' + item.updatedAt
  const cached = urlCache.get(key)
  if (cached) return cached
  for (const k of Array.from(urlCache.keys())) {
    if (k.startsWith(item.id + ':')) {
      try { URL.revokeObjectURL(urlCache.get(k)) } catch {}
      urlCache.delete(k)
    }
  }
  const blob = item.blob instanceof Blob
    ? item.blob
    : new Blob([item.textContent || ''], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  urlCache.set(key, url)
  return url
}

function isExtractableText(item) {
  if (!item || item.isFolder) return false
  if (typeof item.textContent === 'string') return true
  const ext = extOf(item.name)
  if (['txt', 'md', 'csv', 'json', 'log'].includes(ext)) return true
  if (item.mime && (item.mime.startsWith('text/') || item.mime === 'application/json')) return true
  if (item.type === 'text') return true
  if (item.blob && (ext === 'docx' || (item.mime && item.mime.includes('wordprocessingml')))) return true
  return false
}

function getPreviewText(item) {
  if (!item) return Promise.resolve('')
  if (typeof item.textContent === 'string') return Promise.resolve(item.textContent)
  const key = item.id + ':' + item.updatedAt
  if (textCache.has(key)) return textCache.get(key)
  const promise = (async () => {
    if (!item.blob || !(item.blob instanceof Blob)) return ''
    const ext = extOf(item.name)
    const mime = item.mime || item.blob.type || ''
    if (ext === 'docx' || mime.includes('wordprocessingml')) {
      const mammoth = await loadMammoth()
      const res = await mammoth.extractRawText({ arrayBuffer: await item.blob.arrayBuffer() })
      return (res && res.value) || ''
    }
    if (mime.startsWith('text/') || mime === 'application/json' || ['txt', 'md', 'csv', 'json', 'log'].includes(ext) || item.type === 'text') {
      return await item.blob.text()
    }
    return ''
  })().catch((err) => {
    textCache.delete(key)
    console.warn('[fileStore] 文本提取失败：', item.name, err)
    return ''
  })
  textCache.set(key, promise)
  return promise
}

const totalBytes = computed(() =>
  items.value.reduce((sum, it) => (it.isFolder ? sum : sum + (it.sizeBytes || 0)), 0)
)
const fileCount = computed(() => items.value.filter((it) => !it.isFolder).length)

export function useFileStore() {
  return {
    items,
    ready,
    init,
    childrenOf,
    uploadFiles,
    createFolder,
    renameItem,
    moveItem,
    deleteItems,
    toggleStar,
    getObjectUrl,
    revokeAllUrls,
    getPreviewText,
    isExtractableText,
    totalBytes,
    fileCount,
    formatBytes,
    getTypeMeta,
    FILE_TYPE_META,
    pathOf,
    getDescendantIds,
  }
}
