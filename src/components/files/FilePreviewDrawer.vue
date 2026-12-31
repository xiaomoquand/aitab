<template>
  <div class="layer">
    <div class="overlay-mask" @click="emit('close')" />
    <aside ref="drawerEl" class="drawer" :style="dragStyle" @click.stop>
      <header class="drawer-head" @pointerdown="drag.onPointerDown">
        <button class="icon-btn" title="关闭" aria-label="关闭" @click="emit('close')">
          <Icon name="x" :size="18" />
        </button>
        <span class="drawer-title">文件预览</span>
        <div class="menu-anchor">
          <button
            ref="menuTrigger"
            class="icon-btn"
            title="更多操作"
            aria-label="更多操作"
            @click.stop="toggleMenu()"
          >
            <Icon name="more-h" :size="18" />
          </button>
          <!-- Teleport 到应用窗口：抽屉带 backdrop-filter 且在 .view 内，
               留在原地会被 .view 的 overflow 裁掉 -->
          <Teleport to=".app-window">
            <div
              v-if="menuOpen"
              ref="menuPanel"
              class="popmenu menu"
              :style="menuStyle"
              @click.stop
            >
              <button class="popmenu-item" @click="menuAct('rename')"><Icon name="pencil" :size="16" /> 重命名</button>
              <button class="popmenu-item" @click="menuAct('move')"><Icon name="folder" :size="16" /> 移动到…</button>
              <button class="popmenu-item" @click="onToggleStar"><Icon name="star" :size="16" /> {{ isStarred ? '取消收藏' : '收藏' }}</button>
              <div class="popmenu-sep" />
              <button class="popmenu-item danger" @click="menuAct('delete')"><Icon name="trash" :size="16" /> 删除</button>
            </div>
          </Teleport>
        </div>
      </header>

      <div class="drawer-body">
        <!-- 真实预览区 -->
        <div class="preview-stage">
          <div v-if="kind === 'image'" class="image-wrap">
            <img :key="url" :src="url" :alt="file.name" class="preview-img" title="点击放大" @click="lightbox = true" />
            <button class="btn btn-ghost zoom-btn" @click="lightbox = true">
              <Icon name="expand" :size="14" /> 全屏看图
            </button>
          </div>

          <video
            v-else-if="kind === 'video'"
            :key="url"
            controls
            playsinline
            :src="url"
            style="width:100%; border-radius:12px; background:#000"
          ></video>

          <div v-else-if="kind === 'audio'" class="audio-box card">
            <div class="preview-tile audio-tile" :style="{ background: meta.color }">
              <Icon name="file-audio" :size="40" color="#fff" />
            </div>
            <p class="audio-name">{{ file.name }}</p>
            <audio :key="url" controls :src="url" style="width:100%"></audio>
          </div>

          <div v-else-if="kind === 'text'" class="text-box card">
            <div v-if="textLoading" class="text-hint">正在读取文件…</div>
            <pre v-else-if="previewText" class="text-pre">{{ previewText }}</pre>
            <div v-else class="fallback-box compact">
              <Icon :name="meta.icon" :size="34" :color="meta.color" />
              <p class="fallback-tip">{{ textError ? '文件解析失败，可下载后打开' : '文件暂无文本内容，可下载后打开' }}</p>
            </div>
          </div>

          <iframe
            v-else-if="kind === 'pdf'"
            :key="url"
            :src="url"
            style="width:100%; height:280px; border:none; border-radius:12px; background:#fff"
            title="PDF 预览"
          ></iframe>

          <div v-else class="fallback-box card">
            <div class="preview-tile" :style="{ background: meta.color }">
              <Icon :name="meta.icon" :size="52" color="#fff" />
            </div>
            <p class="fallback-tip">该格式暂不支持在线预览，可下载后打开</p>
          </div>
        </div>

        <h3 class="preview-name">{{ file.name }}</h3>
        <span class="preview-type">{{ meta.label }} 文件</span>

        <div class="info-card card">
          <div class="info-row">
            <span class="info-k">文件大小</span>
            <span class="info-v">{{ formatBytes(file.sizeBytes) }}</span>
          </div>
          <div class="info-row">
            <span class="info-k">修改日期</span>
            <span class="info-v">{{ file.date }}</span>
          </div>
          <div class="info-row">
            <span class="info-k">所在位置</span>
            <span class="info-v location-v">{{ locationText }}</span>
          </div>
          <div class="info-row">
            <span class="info-k">文件类型</span>
            <span class="info-v">{{ meta.label }}</span>
          </div>
          <div class="info-row">
            <span class="info-k">来源</span>
            <span class="info-v" :style="{ color: file.isSeed ? 'var(--accent)' : 'var(--green)' }">
              {{ file.isSeed ? '内置示例资料' : '本地上传' }}
            </span>
          </div>
        </div>

        <div class="preview-actions">
          <button class="btn btn-block ai-btn" :disabled="aiLoading" @click="askAi">
            <Icon name="sparkles" :size="17" /> {{ aiLoading ? '正在准备 AI 内容…' : '问 AI 总结/讲解' }}
          </button>
          <div class="action-row">
            <button class="btn btn-ghost" @click="openExternal">
              <Icon name="eye" :size="16" /> 打开文件
            </button>
            <a class="btn btn-ghost" :href="url" :download="file.name" @click="toast('已开始下载')">
              <Icon name="download" :size="16" /> 下载文件
            </a>
          </div>
          <div class="action-row">
            <button class="btn btn-ghost" @click="shareFile">
              <Icon name="share" :size="16" /> 分享
            </button>
            <button class="btn btn-ghost" @click="onToggleStar">
              <Icon :name="isStarred ? 'star-fill' : 'star'" :size="16" :style="isStarred ? { color: 'var(--orange)' } : {}" />
              {{ isStarred ? '已收藏' : '收藏' }}
            </button>
          </div>
        </div>
      </div>

      <!-- 全屏看图（必须 Teleport 到 body 避免窗口 transform 影响 fixed 定位） -->
      <Teleport to="body">
        <div v-if="lightbox" class="img-lightbox" @click="lightbox = false">
          <img :src="url" :alt="file.name" />
          <button class="lightbox-close" title="关闭" @click="lightbox = false">
            <Icon name="x" :size="22" color="#fff" />
          </button>
          <p class="lightbox-tip">点击任意处或按 ESC 关闭</p>
        </div>
      </Teleport>
    </aside>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import Icon from '../Icon.vue'
import { useFileStore, getTypeMeta, formatBytes } from '../../services/fileStore.js'
import { useToast } from '../../composables/useToast.js'
import { requestAiPrompt } from '../../composables/useToolIntent.js'
import { navigateTo } from '../../services/toolBus.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'
import { useSheetDrag } from '../../composables/useSheetDrag.js'
import { usePopover } from '../../composables/usePopover.js'

const props = defineProps({
  file: { type: Object, required: true },
  starred: { type: Boolean, default: undefined },
})
const emit = defineEmits(['close', 'toggle-star', 'rename', 'move', 'delete'])

const { getObjectUrl, getPreviewText, isExtractableText, pathOf } = useFileStore()
const { toast } = useToast()

const drawerEl = ref(null)
const lightbox = ref(false)
const textLoading = ref(false)
const textError = ref(false)
const previewText = ref('')
const aiLoading = ref(false)
let textSeq = 0

const DRAWER_ID = 'file-preview-drawer'
const LIGHTBOX_ID = 'file-preview-lightbox'

/* 抽屉向右拖拽关闭 */
const drag = useSheetDrag({ onClose: () => emit('close') })
// 提到顶层，模板才会自动解包 computed ref（直接用 drag.style 不生效）
const dragStyle = drag.style

/* 「更多操作」浮层：fixed 定位 + 外部 pointerdown 关闭 + Escape 只关最上层 */
const {
  open: menuOpen,
  style: menuStyle,
  triggerEl: menuTrigger,
  panelEl: menuPanel,
  toggle: toggleMenu,
  close: closeMenu,
} = usePopover({ id: 'file-preview-menu', placement: 'bottom-end' })

onMounted(() => {
  registerOverlay({ id: DRAWER_ID, close: () => emit('close'), el: drawerEl.value })
})

onBeforeUnmount(() => {
  unregisterOverlay(DRAWER_ID)
  unregisterOverlay(LIGHTBOX_ID)
})

/* 全屏看图是独立一层：Escape 先关它，再关抽屉 */
watch(lightbox, (on) => {
  if (on) registerOverlay({ id: LIGHTBOX_ID, close: () => { lightbox.value = false } })
  else unregisterOverlay(LIGHTBOX_ID)
})

const meta = computed(() => getTypeMeta(props.file))
const url = computed(() => getObjectUrl(props.file))
const isStarred = computed(() =>
  props.starred !== undefined ? props.starred : Boolean(props.file.starred)
)
const locationText = computed(() => pathOf(props.file.parentId || 'root'))

const kind = computed(() => {
  const f = props.file
  if (!f) return 'fallback'
  if (f.type === 'image') return 'image'
  if (f.type === 'video') return 'video'
  if (f.type === 'audio') return 'audio'
  if (isExtractableText(f)) return 'text'
  if (f.type === 'pdf' && f.blob) return 'pdf'
  return 'fallback'
})

watch(
  () => [props.file && props.file.id, props.file && props.file.updatedAt],
  async () => {
    const seq = ++textSeq
    previewText.value = ''
    textError.value = false
    lightbox.value = false
    closeMenu()
    if (!props.file || kind.value !== 'text') {
      textLoading.value = false
      return
    }
    textLoading.value = true
    try {
      const t = await getPreviewText(props.file)
      if (seq === textSeq) previewText.value = t || ''
    } catch {
      if (seq === textSeq) textError.value = true
    } finally {
      if (seq === textSeq) textLoading.value = false
    }
  },
  { immediate: true }
)

function menuAct(action) {
  closeMenu()
  emit(action, props.file)
}

function onToggleStar() {
  closeMenu()
  emit('toggle-star', props.file.id)
}

function openExternal() {
  if (!url.value) return
  window.open(url.value, '_blank')
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function shrinkImage(blob) {
  const objUrl = URL.createObjectURL(blob)
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = reject
      im.src = objUrl
    })
    const maxDim = 1280
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally {
    URL.revokeObjectURL(objUrl)
  }
}

async function buildImageDataUrl(file) {
  let blob = file.blob
  if (!(blob instanceof Blob)) {
    const resp = await fetch(url.value)
    blob = await resp.blob()
  }
  if (blob.size > 1024 * 1024) {
    try {
      return await shrinkImage(blob)
    } catch {}
  }
  return await blobToDataUrl(blob)
}

async function askAi() {
  if (!props.file || aiLoading.value) return
  aiLoading.value = true
  try {
    if (props.file.type === 'image') {
      let dataUrl = ''
      try {
        dataUrl = await buildImageDataUrl(props.file)
      } catch {
        toast('图片读取失败，无法发送给 AI', 'error')
        return
      }
      requestAiPrompt(
        '请识别并讲解这张图片的内容要点。',
        true,
        [{ name: props.file.name, type: 'image', dataUrl }]
      )
      navigateTo('ai')
      return
    }
    const text = await getPreviewText(props.file)
    if (text && text.trim()) {
      requestAiPrompt(
        '请帮我提炼总结这份《' + props.file.name + '》的内容要点，并给出课堂使用建议。',
        true,
        [{ name: props.file.name, type: 'file', content: text.slice(0, 20000) }]
      )
      navigateTo('ai')
    } else {
      toast('该格式暂不支持文本解析，无法直接问 AI', 'info')
    }
  } finally {
    aiLoading.value = false
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
      return true
    } catch {
      return false
    }
  }
}

async function shareFile() {
  const src = previewText.value || props.file.textContent || ''
  const summary = src.trim().slice(0, 120)
  const info = '文件名：' + props.file.name + '\n大小：' + formatBytes(props.file.sizeBytes) + (summary ? '\n摘要：' + summary : '')
  if (navigator.share) {
    try {
      await navigator.share({ title: props.file.name, text: info })
      return
    } catch (e) {
      if (e && e.name === 'AbortError') return
    }
  }
  await copyText(info)
  toast('文件信息已复制，本地文件可下载后发送给同事')
}

/* Escape 统一交给浮层栈：全屏看图 → 更多菜单 → 抽屉，栈顶优先。
   抽屉与看图层已各自 registerOverlay，这里不再自带 keydown 监听。 */
</script>

<style scoped>
.layer {
  position: absolute;
  inset: -22px;
  z-index: 45;
}
.drawer-head {
  height: 54px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px;
  border-bottom: 1px solid var(--line);
  position: relative;
}
.drawer-title {
  font-size: 15px;
  font-weight: 600;
}
.icon-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-2);
  transition: background 0.18s ease;
}
.icon-btn:hover {
  background: var(--inset);
  color: var(--text-1);
}
.menu-anchor {
  position: relative;
}
.menu {
  min-width: 168px;
}
.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 20px 22px 26px;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.preview-stage {
  width: 100%;
  min-height: 150px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.image-wrap {
  position: relative;
  width: 100%;
}
.preview-img {
  display: block;
  max-width: 100%;
  max-height: 320px;
  margin: 0 auto;
  border-radius: 12px;
  cursor: zoom-in;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.16);
}
.zoom-btn {
  position: absolute;
  right: 10px;
  bottom: 10px;
  height: 30px;
  font-size: var(--fs-md);
  padding: 0 11px;
}
.preview-tile {
  width: 88px;
  height: 88px;
  border-radius: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.18);
}
.fallback-box {
  width: 100%;
  padding: 26px 16px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.fallback-box.compact {
  box-shadow: none;
  background: transparent;
  padding: 20px 8px;
  gap: 8px;
}
.fallback-tip {
  font-size: var(--fs-lg);
  color: var(--text-2);
  text-align: center;
}
.audio-box {
  width: 100%;
  padding: 22px 18px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.audio-tile {
  width: 76px;
  height: 76px;
}
.audio-name {
  font-size: var(--fs-lg);
  font-weight: 600;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text-box {
  width: 100%;
  overflow: hidden;
  background: var(--card-solid);
}
.text-hint {
  padding: 26px 14px;
  text-align: center;
  font-size: var(--fs-lg);
  color: var(--text-3);
}
.text-pre {
  margin: 0;
  padding: 14px 15px;
  max-height: 260px;
  overflow: auto;
  user-select: text;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: var(--fs-lg);
  line-height: 1.7;
  color: var(--text-1);
}
.preview-name {
  margin-top: 16px;
  font-size: var(--fs-2xl);
  font-weight: 700;
  text-align: center;
  word-break: break-all;
}
.preview-type {
  margin-top: 6px;
  font-size: var(--fs-md);
  color: var(--text-3);
  background: var(--inset);
  padding: 3px 11px;
  border-radius: 999px;
}
.info-card {
  width: 100%;
  margin-top: 18px;
  padding: 6px 16px;
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  font-size: var(--fs-lg);
}
.info-row + .info-row {
  border-top: 1px solid var(--line);
}
.info-k {
  color: var(--text-2);
  flex: none;
}
.info-v {
  font-weight: 600;
  text-align: right;
}
.location-v {
  font-size: var(--fs-md);
  word-break: break-all;
}
.preview-actions {
  width: 100%;
  margin-top: 18px;
}
.ai-btn {
  background: linear-gradient(135deg, #7c4dff 0%, #5b5bff 45%, #0a84ff 100%);
  color: #fff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 8px 20px rgba(100, 80, 255, 0.32);
}
.ai-btn:hover {
  filter: brightness(1.06);
}
.action-row {
  display: flex;
  gap: 9px;
  margin-top: 10px;
}
.action-row .btn {
  flex: 1;
  padding: 0 8px;
  font-size: var(--fs-lg);
  text-decoration: none;
}
.img-lightbox {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(0, 0, 0, 0.92);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: zoom-out;
}
.img-lightbox img {
  max-width: 92vw;
  max-height: 88vh;
  object-fit: contain;
  border-radius: 8px;
}
.lightbox-close {
  position: absolute;
  top: 22px;
  right: 24px;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
}
.lightbox-tip {
  position: absolute;
  bottom: 24px;
  left: 0;
  right: 0;
  text-align: center;
  color: rgba(255, 255, 255, 0.75);
  font-size: var(--fs-lg);
}
</style>
