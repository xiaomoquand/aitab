<template>
  <div class="layer">
    <motion.div class="overlay-mask" v-bind="variants.overlay" @click="emit('close')" />
    <!-- 拖拽位移作用在包裹层上，与抽屉自身的入场动画互不覆盖 -->
    <div ref="drawerEl" class="drag-wrap" :style="dragStyle">
      <motion.aside class="drawer" v-bind="variants.drawer" @click.stop>
        <header class="drawer-head" @pointerdown="drag.onPointerDown">
          <UiIconButton label="关闭" @click="emit('close')">
            <Icon name="x" :size="18" />
          </UiIconButton>
          <span class="drawer-title">文件预览</span>
          <UiMenu :open="menuOpen" overlay-id="file-preview-menu" @update:open="menuOpen = $event">
            <template #trigger>
              <UiIconButton label="更多操作" @click.stop>
                <Icon name="more-h" :size="18" />
              </UiIconButton>
            </template>
            <DropdownMenuItem class="ui-menu-item" @select="menuAct('rename')"><Icon name="pencil" :size="15" /> 重命名</DropdownMenuItem>
            <DropdownMenuItem class="ui-menu-item" @select="menuAct('move')"><Icon name="folder" :size="15" /> 移动到…</DropdownMenuItem>
            <DropdownMenuItem class="ui-menu-item" @select="onToggleStar"><Icon name="star" :size="15" /> {{ isStarred ? '取消收藏' : '收藏' }}</DropdownMenuItem>
            <DropdownMenuSeparator class="ui-menu-sep" />
            <DropdownMenuItem class="ui-menu-item danger" @select="menuAct('delete')"><Icon name="trash" :size="15" /> 删除</DropdownMenuItem>
          </UiMenu>
        </header>

        <div class="drawer-body">
          <!-- 真实预览区 -->
          <div class="preview-stage">
            <div v-if="kind === 'image'" class="image-wrap">
              <img :key="url" :src="url" :alt="file.name" class="preview-img" title="点击放大" @click="lightbox = true" />
              <UiButton variant="secondary" size="sm" class="zoom-btn" @click="lightbox = true">
                <template #icon><Icon name="expand" :size="14" /></template>
                全屏看图
              </UiButton>
            </div>

            <video
              v-else-if="kind === 'video'"
              :key="url"
              class="preview-media"
              controls
              playsinline
              :src="url"
            ></video>

            <div v-else-if="kind === 'audio'" class="audio-box card">
              <div class="preview-tile audio-tile" :style="{ background: meta.color }">
                <Icon name="file-audio" :size="40" color="#fff" />
              </div>
              <p class="audio-name t-body">{{ file.name }}</p>
              <audio :key="url" controls :src="url" style="width: 100%"></audio>
            </div>

            <div v-else-if="kind === 'text'" class="text-box card">
              <div v-if="textLoading" class="text-hint t-body">正在读取文件…</div>
              <pre v-else-if="previewText" class="text-pre">{{ previewText }}</pre>
              <div v-else class="fallback-box compact">
                <Icon :name="meta.icon" :size="34" :color="meta.color" />
                <p class="fallback-tip t-body">{{ textError ? '文件解析失败，可下载后打开' : '文件暂无文本内容，可下载后打开' }}</p>
              </div>
            </div>

            <iframe
              v-else-if="kind === 'pdf'"
              :key="url"
              class="preview-media pdf"
              :src="url"
              title="PDF 预览"
            ></iframe>

            <div v-else class="fallback-box card">
              <div class="preview-tile" :style="{ background: meta.color }">
                <Icon :name="meta.icon" :size="52" color="#fff" />
              </div>
              <p class="fallback-tip t-body">该格式暂不支持在线预览，可下载后打开</p>
            </div>
          </div>

          <h3 class="preview-name">{{ file.name }}</h3>
          <span class="preview-type t-footnote">{{ meta.label }} 文件</span>

          <div class="info-card card">
            <div class="info-row" v-for="row in infoRows" :key="row.k">
              <span class="info-k t-body">{{ row.k }}</span>
              <span class="info-v t-body" :class="{ 'location-v t-footnote': row.cls === 'loc', 'num': row.num }" :style="row.color ? { color: row.color } : undefined">{{ row.v }}</span>
            </div>
          </div>

          <div class="preview-actions">
            <UiButton variant="primary" block :loading="aiLoading" @click="askAi">
              <template #icon><Icon name="sparkles" :size="16" /></template>
              {{ aiLoading ? '正在准备 AI 内容…' : '问 AI 总结/讲解' }}
            </UiButton>
            <div class="action-row">
              <UiButton @click="openExternal"><template #icon><Icon name="eye" :size="15" /></template>打开文件</UiButton>
              <a class="ui-btn" :href="url" :download="file.name" @click="toast('已开始下载')"><Icon name="download" :size="15" />下载文件</a>
            </div>
            <div class="action-row">
              <UiButton @click="shareFile"><template #icon><Icon name="share" :size="15" /></template>分享</UiButton>
              <UiButton :class="{ starred: isStarred }" @click="onToggleStar">
                <template #icon><Icon :name="isStarred ? 'star-fill' : 'star'" :size="15" /></template>
                {{ isStarred ? '已收藏' : '收藏' }}
              </UiButton>
            </div>
          </div>
        </div>

        <!-- 全屏看图（必须 Teleport 到 body 避免窗口 transform 影响 fixed 定位） -->
        <Teleport to="body">
          <motion.div v-if="lightbox" class="img-lightbox" v-bind="variants.overlay" @click="lightbox = false">
            <motion.img :src="url" :alt="file.name" :initial="{ scale: 0.92 }" :animate="{ scale: 1, transition: spring.bouncy }" />
            <button class="lightbox-close" title="关闭" aria-label="关闭" @click="lightbox = false">
              <Icon name="x" :size="22" color="#fff" />
            </button>
            <p class="lightbox-tip">点击任意处或按 ESC 关闭</p>
          </motion.div>
        </Teleport>
      </motion.aside>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import Icon from '../Icon.vue'
import { motion } from 'motion-v'
import { DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { spring, variants } from '../../animation/presets.js'
import UiButton from '../ui/UiButton.vue'
import UiIconButton from '../ui/UiIconButton.vue'
import UiMenu from '../ui/UiMenu.vue'
import { useFileStore, getTypeMeta, formatBytes } from '../../services/fileStore.js'
import { useToast } from '../../composables/useToast.js'
import { requestAiPrompt } from '../../composables/useToolIntent.js'
import { navigateTo } from '../../services/toolBus.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'
import { useSheetDrag } from '../../composables/useSheetDrag.js'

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

/* 「更多操作」：reka-ui DropdownMenu，Esc 只关最上层（浮层入栈由 UiMenu 处理） */
const menuOpen = ref(false)
function closeMenu() {
  menuOpen.value = false
}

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
const infoRows = computed(() => {
  const f = props.file
  if (!f) return []
  return [
    { k: '文件大小', v: formatBytes(f.sizeBytes), num: true },
    { k: '修改日期', v: f.date, num: true },
    { k: '所在位置', v: locationText.value, cls: 'loc' },
    { k: '文件类型', v: meta.value.label },
    {
      k: '来源',
      v: f.isSeed ? '内置示例资料' : '本地上传',
      color: f.isSeed ? 'var(--accent-text)' : 'var(--green)',
    },
  ]
})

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
/* 抽屉层从内容区顶边（与侧栏顶同高）铺到窗口右 / 下边缘：
   不遮挡顶栏品牌胶囊与窗口按钮，抽屉头与内容顶对齐 */
.layer {
  position: absolute;
  top: var(--shell-top);
  left: var(--shell-left);
  right: 0;
  bottom: 0;
  z-index: 45;
}
.drag-wrap {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 84%;
  z-index: var(--z-drawer);
}
.drawer {
  width: 100%;
}

/* 导航栏：44 高，左右各一个 36 图标钮，标题绝对居中 */
.drawer-head {
  height: var(--bar-h);
  flex: none;
  display: grid;
  grid-template-columns: var(--bar-h) 1fr var(--bar-h);
  align-items: center;
  justify-items: center;
  padding: 0 var(--g2);
  border-bottom: 1px solid var(--line);
  touch-action: pan-y;
}
.drawer-head .ui-iconbtn:first-child {
  justify-self: start;
}
.drawer-head > :last-child {
  justify-self: end;
}
.drawer-title {
  font-size: var(--t-body);
  font-weight: var(--fw-semibold);
  color: var(--text-1);
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--g5) var(--g5) var(--g6);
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
  border-radius: var(--r-xl);
  cursor: zoom-in;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.16);
}
.zoom-btn {
  position: absolute;
  right: var(--g2);
  bottom: var(--g2);
}
.preview-media {
  width: 100%;
  border: none;
  border-radius: var(--r-xl);
  background: #000;
}
.preview-media.pdf {
  height: 280px;
  background: #fff;
}
.preview-tile {
  width: 88px;
  height: 88px;
  border-radius: var(--r-4xl);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.18);
}
.fallback-box {
  width: 100%;
  padding: var(--g5) var(--g4) var(--g5);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--g3);
}
.fallback-box.compact {
  box-shadow: none;
  background: transparent;
  border-color: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  padding: var(--g5) var(--g2);
  gap: var(--g2);
}
.fallback-tip {
  color: var(--text-2);
  text-align: center;
}
.audio-box {
  width: 100%;
  padding: var(--g5) var(--g4) var(--g4);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--g3);
}
.audio-tile {
  width: 76px;
  height: 76px;
  border-radius: var(--r-3xl);
}
.audio-name {
  font-weight: var(--fw-semibold);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text-box {
  width: 100%;
  overflow: hidden;
  background: var(--surface);
}
.text-hint {
  padding: var(--g5) var(--g3);
  text-align: center;
  color: var(--text-3);
}
.text-pre {
  margin: 0;
  padding: var(--g3) var(--g4);
  max-height: 260px;
  overflow: auto;
  user-select: text;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: var(--t-body);
  line-height: 1.7;
  color: var(--text-1);
}
.preview-name {
  margin-top: var(--g4);
  font-size: var(--t-title2);
  line-height: var(--lh-title2);
  font-weight: var(--fw-bold);
  text-align: center;
  word-break: break-all;
}
.preview-type {
  margin-top: var(--gh);
  color: var(--text-3);
  background: var(--fill-1);
  padding: var(--gh) var(--g3);
  border-radius: var(--r-pill);
}
.info-card {
  width: 100%;
  margin-top: var(--g4);
  padding: var(--g1) var(--g4);
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--g3);
  padding: var(--g3) 0;
}
.info-row + .info-row {
  border-top: 1px solid var(--line);
}
.info-k {
  color: var(--text-2);
  flex: none;
}
.info-v {
  font-weight: var(--fw-semibold);
  text-align: right;
}
.location-v {
  word-break: break-all;
}
.preview-actions {
  width: 100%;
  margin-top: var(--g4);
}
.preview-actions .starred :deep(.icon-bi) {
  color: var(--orange);
}
.action-row {
  display: flex;
  gap: var(--g2);
  margin-top: var(--g2);
}
.action-row > * {
  flex: 1;
  text-decoration: none;
}

/* 全屏看图 */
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
  border-radius: var(--r-lg);
}
.lightbox-close {
  position: absolute;
  top: var(--g5);
  right: var(--g6);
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
  bottom: var(--g6);
  left: 0;
  right: 0;
  text-align: center;
  color: rgba(255, 255, 255, 0.75);
  font-size: 13px;
}
</style>
