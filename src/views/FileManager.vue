<template>
  <div
    ref="viewEl"
    class="view"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <!-- 顶部标题 + 搜索 -->
    <div class="head rise" style="animation-delay: 0.02s">
      <div class="head-text">
        <h2 class="page-title">文件管理</h2>
        <p class="page-sub">本地资料库，文件持久保存在本机</p>
      </div>
      <!-- 组件库 #21 展开工具条：点放大镜原地展开搜索，另有上传 / 新建 / 收藏快捷钮 -->
      <MotionComp
        class="files-toolbar"
        comp="toolbar-dynamic"
        :patches="toolbarPatches"
        @ready="onToolbarReady"
      />
    </div>

    <!-- 新建操作行 -->
    <div class="action-bar rise" style="animation-delay: 0.08s">
      <button class="btn btn-ghost new-folder-btn" @click="openCreateFolder">
        <Icon name="folder-plus" :size="16" /> 新建文件夹
      </button>
      <span class="drop-tip">支持拖拽上传</span>
      <input ref="fileInput" type="file" multiple style="display: none" @change="onFileChange" />
    </div>

    <!-- 初始化加载态 -->
    <div v-if="!ready" class="empty rise files-loading">
      <!-- 组件库 #19 流光骨架屏 + #1 液体进度条 -->
      <MotionComp comp="skeleton-shine" :scale="1.1" />
      <MotionComp comp="liquid-progress" :scale="0.9" />
      <p>正在加载本地资料库…</p>
      <span>首次使用会自动准备班级示例资料</span>
    </div>

    <!-- 搜索结果模式 -->
    <template v-else-if="isSearching">
      <div class="search-meta rise">
        <button class="back-btn" @click="keyword = ''">
          <Icon name="arrow-left" :size="15" /> 返回
        </button>
        <span>找到 <b>{{ searchResults.length }}</b> 个与「{{ keyword.trim() }}」相关的项目</span>
      </div>
      <div v-if="searchResults.length" class="rise">
        <FileRow
          v-for="item in searchResults"
          :key="item.id"
          :item="item"
          :starred="item.starred"
          @preview="openPreview"
          @open-folder="openSearchFolder"
          @star="onToggleStar"
          @rename="openRename"
          @move="openMove"
          @delete="openDelete"
          @download="downloadItem"
          @share="shareItem"
        />
      </div>
      <div v-else class="empty">
        <Icon name="search" :size="40" color="var(--text-3)" />
        <p>没有找到相关文件或文件夹</p>
        <span>换个关键词试试吧</span>
      </div>
    </template>

    <!-- 常规浏览模式 -->
    <template v-else>
      <!-- 分类 chips + 视图切换 -->
      <div class="toolbar rise" style="animation-delay: 0.1s">
        <div class="chips">
          <button
            v-for="c in categories"
            :key="c.id"
            class="chip"
            :class="{ active: category === c.id }"
            @click="category = c.id"
          >
            {{ c.label }}
          </button>
        </div>
        <div class="view-toggle">
          <button :class="{ on: viewMode === 'list' }" title="列表视图" aria-label="列表视图" @click="setViewMode('list')">
            <Icon name="list" :size="16" />
          </button>
          <button :class="{ on: viewMode === 'grid' }" title="网格视图" aria-label="网格视图" @click="setViewMode('grid')">
            <Icon name="grid" :size="16" />
          </button>
        </div>
      </div>

      <!-- 面包屑 -->
      <div class="breadcrumb rise" style="animation-delay: 0.12s">
        <template v-for="(crumb, i) in crumbs" :key="crumb.id">
          <button class="crumb" :class="{ current: i === crumbs.length - 1 }" @click="jumpTo(crumb)">
            {{ crumb.name }}
          </button>
          <Icon v-if="i < crumbs.length - 1" name="chevron-right" :size="13" color="var(--text-3)" />
        </template>
      </div>

      <!-- 文件夹卡片 -->
      <div v-if="visibleFolders.length" class="folder-grid rise" style="animation-delay: 0.14s">
        <div
          v-for="(folder, i) in visibleFolders"
          :key="folder.id"
          class="folder-card card"
          :class="{ 'menu-open': folderMenuId === folder.id }"
          role="button"
          tabindex="0"
          @click="enterFolder(folder)"
          @keyup.enter="enterFolder(folder)"
        >
          <div
            class="folder-tile"
            :style="{ background: folderColor(i) + '22', color: folderColor(i) }"
          >
            <Icon name="folder" :size="26" />
          </div>
          <div class="folder-info">
            <p class="folder-name" :title="folder.name">{{ folder.name }}</p>
            <span class="folder-count">{{ folder.count }} 个项目</span>
          </div>
          <div class="folder-menu-wrap" @click.stop>
            <button
              class="folder-more"
              title="文件夹操作"
              @click="folderMenuId = folderMenuId === folder.id ? '' : folder.id"
            >
              <Icon name="more-h" :size="16" />
            </button>
            <div v-if="folderMenuId === folder.id" class="menu-backdrop" @click="folderMenuId = ''" />
            <div v-if="folderMenuId === folder.id" class="popmenu folder-popmenu">
              <button class="popmenu-item" @click="folderAction(folder, 'open')">
                <Icon name="eye" :size="15" /> 打开
              </button>
              <button class="popmenu-item" @click="folderAction(folder, 'star')">
                <Icon name="star" :size="15" /> {{ folder.starred ? '取消收藏' : '收藏' }}
              </button>
              <button class="popmenu-item" @click="folderAction(folder, 'rename')">
                <Icon name="pencil" :size="15" /> 重命名
              </button>
              <button class="popmenu-item" @click="folderAction(folder, 'move')">
                <Icon name="folder" :size="15" /> 移动到…
              </button>
              <div class="popmenu-sep" />
              <button class="popmenu-item danger" @click="folderAction(folder, 'delete')">
                <Icon name="trash" :size="15" /> 删除
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 文件区域 -->
      <div v-if="visibleFiles.length" class="rise" style="animation-delay: 0.18s">
        <p class="section-label">文件（{{ visibleFiles.length }}）</p>
        <div v-if="viewMode === 'list'">
          <FileRow
            v-for="file in visibleFiles"
            :key="file.id"
            :item="file"
            :starred="file.starred"
            @preview="openPreview"
            @open-folder="enterFolder"
            @star="onToggleStar"
            @rename="openRename"
            @move="openMove"
            @delete="openDelete"
            @download="downloadItem"
            @share="shareItem"
          />
        </div>
        <div v-else class="file-grid">
          <div
            v-for="file in visibleFiles"
            :key="file.id"
            class="file-card card"
            role="button"
            tabindex="0"
            @click="openPreview(file)"
            @keyup.enter="openPreview(file)"
          >
            <div class="file-card-top">
              <div class="file-tile" :style="{ background: getTypeMeta(file).color }">
                <Icon :name="getTypeMeta(file).icon" :size="26" color="#fff" />
              </div>
              <button
                class="grid-star"
                :class="{ active: file.starred }"
                title="收藏切换"
                @click.stop="onToggleStar(file.id)"
              >
                <Icon
                  :name="file.starred ? 'star-fill' : 'star'"
                  :size="17"
                  :style="file.starred ? { color: 'var(--orange)' } : {}"
                />
              </button>
            </div>
            <p class="file-name" :title="file.name">{{ file.name }}</p>
            <span class="file-meta">{{ formatBytes(file.sizeBytes) }} · {{ file.date }}</span>
          </div>
        </div>
      </div>

      <!-- 空状态 -->
      <div v-if="!visibleFolders.length && !visibleFiles.length" class="empty rise">
        <!-- 组件库 #9 磁吸点阵：空状态下的可交互背景 -->
        <MotionComp class="files-magnet" comp="um-magnet-grid" :scale="1.15" />
        <Icon :name="category === 'starred' ? 'star' : 'folder'" :size="40" color="var(--text-3)" />
        <p>{{ emptyTitle }}</p>
        <span>可点击「新建文件夹」，或直接拖拽文件到本页上传</span>
        <div v-if="category !== 'all'" class="empty-reset">
          <button class="btn btn-outline" @click="category = 'all'">查看全部</button>
        </div>
      </div>
    </template>

    <!-- 组件库 #15 悬浮按钮：右下角快捷新建 / 上传 -->
    <MotionComp class="files-fab" comp="app-fab" :patches="fabPatches" @ready="onFabReady" />

    <!-- 拖拽上传提示层 -->
    <div v-if="dragActive" class="drag-overlay">
      <div class="drag-box">
        <div class="drag-icon"><Icon name="upload" :size="36" color="#fff" /></div>
        <p class="drag-title">松开鼠标，上传文件到当前文件夹</p>
        <span class="drag-sub">{{ currentFolderName }}（保存在本机 IndexedDB）</span>
      </div>
    </div>

    <!-- 预览抽屉（传 computed 最新对象，重命名/移动后自动同步） -->
    <FilePreviewDrawer
      v-if="previewFile"
      :file="previewFile"
      :starred="previewFile.starred"
      @close="closePreview"
      @toggle-star="onToggleStar"
      @rename="openRename"
      @move="openMove"
      @delete="openDelete"
    />

    <!-- 新建文件夹弹窗 -->
    <div v-if="activeModal === 'create'" class="modal-mask file-modal-mask" @click="closeModal">
      <div class="modal file-modal" @click.stop>
        <h3 class="modal-title">新建文件夹</h3>
        <p class="modal-desc">位置：{{ currentPathText }}</p>
        <input
          ref="modalInput"
          v-model="inputValue"
          class="form-input"
          placeholder="请输入文件夹名称"
          maxlength="80"
          @keyup.enter="submitCreate"
        />
        <p v-if="formError" class="form-error">{{ formError }}</p>
        <div class="modal-btns">
          <button class="btn btn-ghost" @click="closeModal">取消</button>
          <button class="btn btn-primary" :disabled="!inputValue.trim() || submitting" @click="submitCreate">
            创建
          </button>
        </div>
      </div>
    </div>

    <!-- 重命名弹窗 -->
    <div v-if="activeModal === 'rename'" class="modal-mask file-modal-mask" @click="closeModal">
      <div class="modal file-modal" @click.stop>
        <h3 class="modal-title">重命名</h3>
        <p class="modal-desc">{{ renameTarget ? (renameTarget.isFolder ? '输入新的文件夹名称' : '不填扩展名将自动保留原扩展名（.' + extOf(renameTarget.name) + '）') : '' }}</p>
        <input
          ref="modalInput"
          v-model="inputValue"
          class="form-input"
          placeholder="请输入新名称"
          maxlength="120"
          @keyup.enter="submitRename"
        />
        <p v-if="formError" class="form-error">{{ formError }}</p>
        <div class="modal-btns">
          <button class="btn btn-ghost" @click="closeModal">取消</button>
          <button class="btn btn-primary" :disabled="!inputValue.trim() || submitting" @click="submitRename">
            保存
          </button>
        </div>
      </div>
    </div>

    <!-- 移动到弹窗 -->
    <div v-if="activeModal === 'move'" class="modal-mask file-modal-mask" @click="closeModal">
      <div class="modal file-modal" @click.stop>
        <h3 class="modal-title">移动到…</h3>
        <p class="modal-desc move-name" :title="moveTarget && moveTarget.name">
          选择「{{ moveTarget ? moveTarget.name : '' }}」的目标位置
        </p>
        <div class="move-list">
          <button
            v-for="opt in moveOptions"
            :key="opt.id"
            class="move-opt"
            :class="{ on: moveTargetId === opt.id, disabled: moveTarget && opt.id === moveTarget.parentId }"
            @click="moveTargetId = opt.id"
          >
            <Icon name="folder" :size="17" :color="opt.id === 'root' ? 'var(--accent)' : '#ff9f0a'" />
            <span class="move-path" :title="opt.label">{{ opt.label }}</span>
            <span v-if="moveTarget && opt.id === moveTarget.parentId" class="move-tag">当前</span>
            <Icon v-else-if="moveTargetId === opt.id" name="check" :size="15" color="var(--accent)" />
          </button>
          <div v-if="!moveOptions.length" class="move-empty">没有可选的目标文件夹</div>
        </div>
        <div class="modal-btns">
          <button class="btn btn-ghost" @click="closeModal">取消</button>
          <button
            class="btn btn-primary"
            :disabled="!moveTargetId || (moveTarget && moveTargetId === moveTarget.parentId) || submitting"
            @click="submitMove"
          >
            移动到此
          </button>
        </div>
      </div>
    </div>

    <!-- 删除确认弹窗 -->
    <div v-if="activeModal === 'delete'" class="modal-mask file-modal-mask" @click="closeModal">
      <div class="modal file-modal delete-modal" @click.stop>
        <div class="delete-icon"><Icon name="trash" :size="24" color="#fff" /></div>
        <h3 class="modal-title">确认删除</h3>
        <p class="delete-name">「{{ deleteTarget ? deleteTarget.name : '' }}」</p>
        <p class="modal-desc">
          {{ deleteDescText }}
        </p>
        <div class="modal-btns">
          <button class="btn btn-ghost" @click="closeModal">取消</button>
          <button class="btn btn-primary danger-btn" :disabled="submitting" @click="submitDelete">
            确认删除
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import Icon from '../components/Icon.vue'
import MotionComp from '../motion/MotionComp.vue'
import FileRow from '../components/files/FileRow.vue'
import FilePreviewDrawer from '../components/files/FilePreviewDrawer.vue'
import {
  useFileStore,
  getTypeMeta,
  formatBytes,
} from '../services/fileStore.js'
import { useToast } from '../composables/useToast.js'
import { registerOverlay, unregisterOverlay } from '../composables/useOverlay.js'

const {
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
  pathOf,
  getDescendantIds,
} = useFileStore()

const { toast } = useToast()

const categories = [
  { id: 'all', label: '全部' },
  { id: 'doc', label: '文档' },
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' },
  { id: 'audio', label: '音频' },
  { id: 'zip', label: '压缩包' },
  { id: 'starred', label: '收藏' },
]
const DOC_TYPES = ['doc', 'pdf', 'sheet', 'text', 'ppt']
const FOLDER_COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2']
const VIEW_KEY = 'aitab-files-view-mode'

function readViewMode() {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return v === 'grid' || v === 'list' ? v : 'list'
  } catch {
    return 'list'
  }
}

const keyword = ref('')
const category = ref('all')
const viewMode = ref(readViewMode())
const currentId = ref('root')
const viewEl = ref(null)
const fileInput = ref(null)
const modalInput = ref(null)

const previewId = ref(null)
const folderMenuId = ref('')
const activeModal = ref('')
const inputValue = ref('')
const formError = ref('')
const submitting = ref(false)
const renameTarget = ref(null)
const moveTarget = ref(null)
const moveTargetId = ref('root')
const deleteTarget = ref(null)

const dragActive = ref(false)
let dragDepth = 0

const previewFile = computed(() =>
  items.value.find((it) => it.id === previewId.value && !it.isFolder) || null
)
const isSearching = computed(() => keyword.value.trim().length > 0)

const crumbs = computed(() => {
  const chain = [{ id: 'root', name: '我的文件' }]
  const rev = []
  const seen = new Set()
  let cur = currentId.value === 'root'
    ? null
    : items.value.find((it) => it.id === currentId.value && it.isFolder)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    rev.unshift({ id: cur.id, name: cur.name })
    if (!cur.parentId || cur.parentId === 'root') break
    cur = items.value.find((it) => it.id === cur.parentId && it.isFolder)
  }
  return chain.concat(rev)
})
const currentFolderName = computed(() => crumbs.value[crumbs.value.length - 1].name)
const currentPathText = computed(() => crumbs.value.map((c) => c.name).join(' / '))

const node = computed(() => childrenOf(currentId.value))
const visibleFolders = computed(() => {
  if (category.value === 'all') return node.value.folders
  if (category.value === 'starred') return node.value.folders.filter((f) => f.starred)
  return []
})
const visibleFiles = computed(() => {
  return node.value.files.filter((f) => {
    switch (category.value) {
      case 'all': return true
      case 'doc': return DOC_TYPES.includes(f.type)
      case 'starred': return Boolean(f.starred)
      default: return f.type === category.value
    }
  })
})
const emptyTitle = computed(() => {
  if (category.value === 'starred') return '当前目录还没有收藏的文件'
  if (category.value !== 'all') return '当前目录下没有该分类的文件'
  return '这个文件夹还是空的'
})

const searchResults = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return []
  return items.value
    .filter((it) => it.name.toLowerCase().includes(kw))
    .slice()
    .sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1
      return a.name.localeCompare(b.name, 'zh-CN')
    })
})

const moveOptions = computed(() => {
  if (!moveTarget.value) return []
  const exclude = new Set([moveTarget.value.id])
  if (moveTarget.value.isFolder) {
    for (const id of getDescendantIds(moveTarget.value.id)) exclude.add(id)
  }
  const folders = items.value.filter((it) => it.isFolder && !exclude.has(it.id))
  const opts = [{ id: 'root', label: '我的文件（根目录）' }]
  const mapped = folders
    .map((f) => ({ id: f.id, label: pathOf(f.id), depth: pathOf(f.id).split(' / ').length - 2 }))
    .sort((a, b) => a.depth - b.depth || a.label.localeCompare(b.label, 'zh-CN'))
  return opts.concat(mapped)
})

const deleteDescText = computed(() => {
  if (!deleteTarget.value) return ''
  if (deleteTarget.value.isFolder) {
    const n = getDescendantIds(deleteTarget.value.id).size
    return n > 0
      ? '该文件夹内有 ' + n + ' 个子项目将一并删除，删除后无法恢复。'
      : '这是一个空文件夹，删除后无法恢复。'
  }
  return '删除后文件将从本机资料库中移除，此操作无法恢复。'
})

function extOf(name = '') {
  const idx = name.lastIndexOf('.')
  return idx > 0 ? name.slice(idx + 1) : ''
}

function folderColor(i) {
  return FOLDER_COLORS[i % FOLDER_COLORS.length]
}

function setViewMode(mode) {
  viewMode.value = mode
  try { localStorage.setItem(VIEW_KEY, mode) } catch {}
}

function enterFolder(folder) {
  if (!folder || !folder.isFolder) return
  currentId.value = folder.id
  category.value = 'all'
  folderMenuId.value = ''
}
function openSearchFolder(folder) {
  keyword.value = ''
  currentId.value = folder.id
  category.value = 'all'
}
function jumpTo(crumb) {
  currentId.value = crumb.id
  folderMenuId.value = ''
}

function openPreview(file) {
  if (!file || file.isFolder) {
    if (file) enterFolder(file)
    return
  }
  if (viewEl.value) viewEl.value.scrollTop = 0
  previewId.value = file.id
}
function closePreview() {
  previewId.value = null
}

async function onToggleStar(id) {
  const starredNow = await toggleStar(id)
  if (starredNow !== undefined) {
    toast(starredNow ? '已加入收藏' : '已取消收藏', 'success')
  }
}

async function downloadItem(file) {
  if (!file || file.isFolder) return
  const url = getObjectUrl(file)
  if (!url) return
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  toast('已开始下载', 'success')
}

async function shareItem(file) {
  if (!file) return
  let summary = ''
  try {
    const t = await getPreviewText(file)
    summary = (t || '').trim().slice(0, 120)
  } catch {}
  const info = '文件名：' + file.name + '\n大小：' + formatBytes(file.sizeBytes) + (summary ? '\n摘要：' + summary : '')
  if (navigator.share) {
    try {
      await navigator.share({ title: file.name, text: info })
      return
    } catch (e) {
      if (e && e.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(info)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = info
    document.body.appendChild(ta)
    ta.select()
    try { document.execCommand('copy') } catch {}
    document.body.removeChild(ta)
  }
  toast('文件信息已复制，本地文件可下载后发送给同事')
}

/* ---------------- 弹窗统一控制 ---------------- */
async function focusModalInput() {
  await nextTick()
  if (modalInput.value) {
    modalInput.value.focus()
    modalInput.value.select()
  }
}
function openCreateFolder() {
  folderMenuId.value = ''
  inputValue.value = ''
  formError.value = ''
  activeModal.value = 'create'
  focusModalInput()
}
function openRename(item) {
  folderMenuId.value = ''
  renameTarget.value = item
  if (item.isFolder) {
    inputValue.value = item.name
  } else {
    const dot = item.name.lastIndexOf('.')
    inputValue.value = dot > 0 ? item.name.slice(0, dot) : item.name
  }
  formError.value = ''
  activeModal.value = 'rename'
  focusModalInput()
}
function openMove(item) {
  folderMenuId.value = ''
  moveTarget.value = item
  const opts = computeInitialMoveOptions(item)
  moveTargetId.value = opts.length ? opts[0].id : ''
  formError.value = ''
  activeModal.value = 'move'
}
function computeInitialMoveOptions(item) {
  const exclude = new Set([item.id])
  if (item.isFolder) {
    for (const id of getDescendantIds(item.id)) exclude.add(id)
  }
  const all = [{ id: 'root' }].concat(
    items.value.filter((it) => it.isFolder && !exclude.has(it.id)).map((f) => ({ id: f.id }))
  )
  const nonCurrent = all.filter((o) => o.id !== item.parentId)
  return nonCurrent.length ? nonCurrent : all
}
function openDelete(item) {
  folderMenuId.value = ''
  deleteTarget.value = item
  activeModal.value = 'delete'
}
function closeModal() {
  activeModal.value = ''
  formError.value = ''
  renameTarget.value = null
  moveTarget.value = null
  deleteTarget.value = null
}

function folderAction(folder, action) {
  folderMenuId.value = ''
  if (action === 'open') return enterFolder(folder)
  if (action === 'star') return onToggleStar(folder.id)
  if (action === 'rename') return openRename(folder)
  if (action === 'move') return openMove(folder)
  if (action === 'delete') return openDelete(folder)
}

async function submitCreate() {
  const name = inputValue.value.trim()
  if (!name || submitting.value) return
  submitting.value = true
  try {
    await createFolder(name, currentId.value)
    closeModal()
    toast('已新建文件夹「' + name + '」', 'success')
  } catch (e) {
    formError.value = (e && e.message) || '创建失败，请重试'
  } finally {
    submitting.value = false
  }
}

async function submitRename() {
  const name = inputValue.value.trim()
  if (!name || !renameTarget.value || submitting.value) return
  submitting.value = true
  try {
    const updated = await renameItem(renameTarget.value.id, name)
    closeModal()
    if (updated) toast('已重命名为「' + updated.name + '」', 'success')
  } catch (e) {
    formError.value = (e && e.message) || '重命名失败'
  } finally {
    submitting.value = false
  }
}

async function submitMove() {
  if (!moveTarget.value || !moveTargetId.value || submitting.value) return
  const item = moveTarget.value
  const dest = moveTargetId.value
  if (dest === item.parentId) {
    closeModal()
    return
  }
  submitting.value = true
  try {
    const ok = await moveItem(item.id, dest)
    if (!ok) {
      formError.value = '无法移动到该位置（不能移动到自身或其子孙文件夹内）'
      return
    }
    closeModal()
    toast('已移动到 ' + pathOf(dest), 'success')
  } catch (e) {
    formError.value = (e && e.message) || '移动失败'
  } finally {
    submitting.value = false
  }
}

async function submitDelete() {
  if (!deleteTarget.value || submitting.value) return
  submitting.value = true
  try {
    await deleteItems([deleteTarget.value.id])
    closeModal()
    toast('已删除', 'success')
  } catch (e) {
    formError.value = (e && e.message) || '删除失败'
  } finally {
    submitting.value = false
  }
}

/* ---------------- 上传与拖拽 ---------------- */
function triggerUpload() {
  if (fileInput.value) fileInput.value.click()
}
async function handleFiles(fileList) {
  const files = Array.from(fileList || [])
  if (!files.length) return
  if (!ready.value) await init()
  try {
    const added = await uploadFiles(files, currentId.value)
    if (category.value !== 'all') category.value = 'all'
    toast('已上传 ' + added.length + ' 个文件', 'success')
  } catch (e) {
    toast('上传失败：' + ((e && e.message) || '存储空间不足'), 'error')
  }
}
function onFileChange(e) {
  handleFiles(e.target.files)
  e.target.value = ''
}
function hasDragFiles(e) {
  const types = e.dataTransfer && e.dataTransfer.types
  return Boolean(types && Array.from(types).includes('Files'))
}
function onDragEnter(e) {
  if (!hasDragFiles(e)) return
  e.preventDefault()
  dragDepth++
  dragActive.value = true
}
function onDragOver(e) {
  if (!hasDragFiles(e)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}
function onDragLeave(e) {
  if (!hasDragFiles(e)) return
  e.preventDefault()
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dragActive.value = false
}
function onDrop(e) {
  e.preventDefault()
  dragDepth = 0
  dragActive.value = false
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
    handleFiles(e.dataTransfer.files)
  }
}

/* ---------------- 生命周期与状态联动 ---------------- */
watch(previewFile, (pf) => {
  if (previewId.value && !pf) previewId.value = null
})

watch(
  [previewFile, activeModal],
  ([pf, modal]) => {
    if (!viewEl.value) return
    if (pf || modal) viewEl.value.style.overflow = 'hidden'
    else viewEl.value.style.overflow = ''
  },
  { immediate: true }
)

watch(items, () => {
  if (currentId.value !== 'root') {
    const exists = items.value.some((it) => it.id === currentId.value && it.isFolder)
    if (!exists) currentId.value = 'root'
  }
})

/* 弹窗走浮层栈：Escape 只关最上层；焦点进入弹窗，关闭后回到触发元素 */
const MODAL_OVERLAY_ID = 'file-modal'
watch(activeModal, async (modal) => {
  if (modal) {
    await nextTick()
    registerOverlay({
      id: MODAL_OVERLAY_ID,
      close: closeModal,
      el: document.querySelector('.file-modal'),
    })
  } else {
    unregisterOverlay(MODAL_OVERLAY_ID)
  }
})
onUnmounted(() => unregisterOverlay(MODAL_OVERLAY_ID))

/* ---------- 组件库接入：展开工具条 / 悬浮按钮 ---------- */
const toolbarPatches = [
  {
    sel: '.td-tools button:nth-of-type(1)',
    attr: { 'aria-label': '上传文件' },
    html: '<i class="bi bi-upload" aria-hidden="true"></i>',
  },
  {
    sel: '.td-tools button:nth-of-type(2)',
    attr: { 'aria-label': '新建文件夹' },
    html: '<i class="bi bi-folder-plus" aria-hidden="true"></i>',
  },
  {
    sel: '.td-tools button:nth-of-type(3)',
    attr: { 'aria-label': '只看收藏' },
    html: '<i class="bi bi-star-fill" aria-hidden="true"></i>',
  },
  { sel: '.td-in', attr: { placeholder: '搜索全部文件', 'aria-label': '搜索全部文件' } },
  { sel: '.td-chip', index: 0, text: '课件' },
  { sel: '.td-chip', index: 1, text: '试卷' },
  { sel: '.td-chip', index: 2, text: '通知' },
]
let toolbarRoot = null
function onToolbarReady(root) {
  toolbarRoot = root
  const input = root.querySelector('.td-in')
  const st = root.querySelector('.td-st')
  if (!input) return
  // 组件自带的 run() 会写演示用的结果数，这里用真实搜索结果覆盖
  const syncStatus = () => {
    if (!st) return
    const v = input.value.trim()
    st.textContent = v
      ? `找到 ${searchResults.value.length} 个与「${v}」相关的项目`
      : '点放大镜，原地展开搜索'
  }
  input.value = keyword.value
  input.addEventListener('input', () => {
    keyword.value = input.value
    syncStatus()
  })
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === input) setTimeout(syncStatus, 0)
  })
  root.querySelectorAll('.td-chip').forEach((chip) =>
    chip.addEventListener('click', () => {
      keyword.value = chip.textContent
      setTimeout(syncStatus, 0)
    }),
  )
  root.querySelector('.td-back')?.addEventListener('click', () => {
    keyword.value = ''
  })
  root.querySelector('.td-clear')?.addEventListener('click', () => {
    keyword.value = ''
  })
  const tools = [...root.querySelectorAll('.td-tools .td-b')]
  tools[0]?.addEventListener('click', () => triggerUpload())
  tools[1]?.addEventListener('click', () => openCreateFolder())
  tools[2]?.addEventListener('click', () => {
    category.value = 'starred'
  })
  syncStatus()
}
watch(keyword, (v) => {
  const input = toolbarRoot?.querySelector('.td-in')
  if (input && input.value !== v) input.value = v
})

const fabPatches = [
  { sel: '.fb-item', index: 0, attr: { 'data-a': '上传文件' } },
  { sel: '.fb-item .fb-lb', index: 0, text: '上传文件' },
  { sel: '.fb-item', index: 1, attr: { 'data-a': '新建文件夹' } },
  { sel: '.fb-item .fb-lb', index: 1, text: '新建文件夹' },
  { sel: '.fb-item', index: 2, attr: { 'data-a': '只看收藏' } },
  { sel: '.fb-item .fb-lb', index: 2, text: '只看收藏' },
]
function onFabReady(root) {
  if (typeof root.fbSet === 'function') root.fbSet(false)
  const items = [...root.querySelectorAll('.fb-item')]
  items[0]?.addEventListener('click', () => triggerUpload())
  items[1]?.addEventListener('click', () => openCreateFolder())
  items[2]?.addEventListener('click', () => {
    category.value = 'starred'
  })
}

onMounted(async () => {
  await init()
})

onUnmounted(() => {
  revokeAllUrls()
})
</script>

<style scoped>
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.head-text {
  min-width: 0;
}
.page-sub {
  white-space: nowrap;
}
.clear-btn {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--line-strong);
  color: var(--card-solid);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.action-bar {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 12px;
}
.action-bar .btn {
  height: 36px;
  font-size: var(--fs-lg);
  padding: 0 15px;
}
.drop-tip {
  margin-left: auto;
  font-size: var(--fs-md);
  color: var(--text-3);
}
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 14px;
}
.chips {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
  padding-bottom: 2px;
}
.chips::-webkit-scrollbar {
  display: none;
}
.chips .chip {
  height: 29px;
  padding: 0 12px;
  font-size: var(--fs-md);
}
.view-toggle {
  flex: none;
  display: flex;
  gap: 2px;
  background: var(--inset);
  border-radius: var(--r-lg);
  padding: 3px;
}
.view-toggle button {
  position: relative;
  width: 34px;
  height: 30px;
  border-radius: var(--r-md);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  transition: transform var(--dur-3) var(--ease-apple), opacity var(--dur-3) var(--ease-apple);
}
/* 触控热区：视觉 34×30 → 可点区域 36×36（≈屏幕 44px） */
.view-toggle button::after {
  content: '';
  position: absolute;
  inset: -1px -1px -3px -1px;
}
.view-toggle button.on {
  background: var(--card-solid);
  color: var(--accent);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
}
.breadcrumb {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin: 12px 2px 10px;
  font-size: var(--fs-lg);
}
.crumb {
  color: var(--text-2);
  padding: 3px 7px;
  border-radius: 7px;
  transition: background 0.18s ease;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crumb:hover {
  background: var(--inset);
}
.crumb.current {
  color: var(--text-1);
  font-weight: 600;
}
.folder-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.folder-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 10px 12px 12px;
  cursor: pointer;
  text-align: left;
}
.folder-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-hover);
}
.folder-card.menu-open {
  z-index: 70;
}
.folder-tile {
  width: 40px;
  height: 40px;
  border-radius: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.folder-info {
  flex: 1;
  min-width: 0;
}
.folder-name {
  font-size: var(--fs-lg);
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.folder-count {
  font-size: var(--fs-sm);
  color: var(--text-3);
  margin-top: 3px;
  display: block;
}
.folder-menu-wrap {
  position: relative;
  flex: none;
}
.folder-more {
  width: 26px;
  height: 28px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.folder-more:hover {
  background: var(--inset);
  color: var(--text-1);
}
.folder-popmenu {
  right: 0;
  top: 30px;
  min-width: 150px;
}
.menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 59;
}
.section-label {
  font-size: var(--fs-md);
  font-weight: 600;
  color: var(--text-3);
  margin: 14px 4px 8px;
  letter-spacing: 0.04em;
}
.file-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.file-card {
  padding: 13px 13px 12px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  cursor: pointer;
}
.file-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-hover);
}
.file-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.file-tile {
  width: 44px;
  height: 44px;
  border-radius: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.14);
}
.grid-star {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.grid-star:hover {
  background: var(--inset);
}
.grid-star.active {
  color: var(--orange);
}
.file-name {
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-all;
  min-height: 34px;
}
.file-meta {
  font-size: var(--fs-sm);
  color: var(--text-3);
}
.search-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
  margin-bottom: 10px;
  font-size: var(--fs-lg);
  color: var(--text-2);
}
.search-meta b {
  color: var(--accent);
}
.back-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: var(--fs-lg);
  font-weight: 600;
  color: var(--accent);
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--accent-soft);
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--text-2);
  padding: 44px 0 30px;
}
.empty p {
  font-size: var(--fs-xl);
  font-weight: 600;
}
.empty span {
  font-size: var(--fs-md);
  color: var(--text-3);
}
.empty-reset {
  margin-top: 8px;
}
.empty-reset .btn {
  height: 32px;
  font-size: var(--fs-lg);
}

/* 拖拽提示层 */
.drag-overlay {
  position: absolute;
  inset: -22px;
  z-index: 65;
  background: rgba(10, 132, 255, 0.14);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.drag-box {
  width: 80%;
  padding: 32px 20px;
  border-radius: 24px;
  background: var(--float-bg);
  border: 2px dashed var(--accent);
  box-shadow: var(--shadow-pop);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.drag-icon {
  width: 66px;
  height: 66px;
  border-radius: 20px;
  background: linear-gradient(135deg, var(--accent), var(--teal));
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 10px 24px rgba(10, 132, 255, 0.32);
}
.drag-title {
  font-size: var(--fs-2xl);
  font-weight: 700;
  color: var(--text-1);
  text-align: center;
}
.drag-sub {
  font-size: var(--fs-md);
  color: var(--text-3);
}

/* 弹窗（覆盖全局 z-index:50，确保高于抽屉 z-index:45） */
.file-modal-mask {
  position: absolute;
  inset: 0;
  z-index: 70;
}
.file-modal {
  padding: 22px 20px 18px;
}
.modal-title {
  font-size: var(--fs-2xl);
  font-weight: 700;
  margin-bottom: 6px;
}
.modal-desc {
  font-size: var(--fs-lg);
  color: var(--text-2);
  margin-bottom: 14px;
  line-height: 1.55;
  word-break: break-all;
}
.modal-desc.move-name {
  margin-bottom: 10px;
  max-height: 40px;
  overflow: hidden;
}
.form-error {
  margin-top: 8px;
  font-size: var(--fs-md);
  color: var(--red);
}
.modal-btns {
  display: flex;
  gap: 10px;
  margin-top: 18px;
}
.modal-btns .btn {
  flex: 1;
}
.move-list {
  max-height: 240px;
  overflow-y: auto;
  background: var(--inset);
  border-radius: 13px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.move-opt {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 9px 10px;
  border-radius: 9px;
  font-size: var(--fs-lg);
  text-align: left;
  color: var(--text-1);
}
.move-opt:hover {
  background: var(--card-solid);
}
.move-opt.on {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}
.move-opt.disabled {
  opacity: 0.5;
}
.move-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.move-tag {
  font-size: var(--fs-sm);
  color: var(--text-3);
  background: var(--card);
  padding: 1px 7px;
  border-radius: 999px;
}
.move-empty {
  padding: 16px;
  text-align: center;
  font-size: var(--fs-md);
  color: var(--text-3);
}
.delete-modal {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.delete-icon {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: linear-gradient(135deg, #ff6b60, #e5322d);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
  box-shadow: 0 8px 20px rgba(229, 50, 45, 0.3);
}
.delete-name {
  font-size: var(--fs-xl);
  font-weight: 700;
  margin-bottom: 6px;
  word-break: break-all;
  max-width: 100%;
}
.delete-modal .modal-desc {
  margin-bottom: 0;
}
.danger-btn {
  background: linear-gradient(180deg, #ff5a52 0%, #e5322d 100%);
  box-shadow: 0 8px 18px rgba(229, 50, 45, 0.28);
}

/* 组件库接入的布局适配 */
.files-toolbar {
  flex: none;
}
.files-loading {
  gap: 12px;
}
.files-magnet {
  margin-bottom: 6px;
}
/* 悬浮按钮：只保留主按钮与展开动作，组件自带的演示卡片背景隐藏
   （组件 HTML / 脚本 / 动效原样不动，仅做几何与背景适配） */
.files-fab {
  position: sticky;
  bottom: 0;
  z-index: 20;
  width: 140px;
  height: 0;
  margin-top: auto;
  margin-left: auto;
  pointer-events: none;
}
.files-fab :deep(.c-app-fab) {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 140px;
  height: 196px;
  background: none;
  box-shadow: none;
  border-radius: 0;
  overflow: visible;
  pointer-events: none;
}
.files-fab :deep(.c-app-fab .fb-bg),
.files-fab :deep(.c-app-fab .fb-mask) {
  display: none;
}
.files-fab :deep(.c-app-fab .fb-main) {
  pointer-events: auto;
}
.files-fab :deep(.c-app-fab.is-open .fb-dial) {
  pointer-events: auto;
}
</style>
