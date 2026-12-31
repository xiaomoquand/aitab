<template>
  <div class="file-row card" :class="{ 'menu-open': menuOpen }" @click="onRowClick">
    <div class="row-tile" :style="{ background: meta.color }">
      <Icon :name="meta.icon" :size="20" color="#fff" />
    </div>
    <div class="row-main">
      <p class="row-name">{{ item.name }}</p>
      <span class="row-meta">{{ metaText }}</span>
    </div>
    <button
      class="row-icon star-btn"
      :class="{ active: isStarred }"
      :title="isStarred ? '取消收藏' : '收藏'"
      :aria-label="isStarred ? '取消收藏' : '收藏'"
      @click.stop="onStar"
    >
      <Icon :name="isStarred ? 'star-fill' : 'star'" :size="16" :style="isStarred ? { color: 'var(--orange)' } : {}" />
    </button>
    <div class="menu-wrap" @click.stop>
      <button
        ref="menuTrigger"
        class="row-icon"
        title="更多操作"
        aria-label="更多操作"
        @click="toggleMenu()"
      >
        <Icon name="more-h" :size="17" />
      </button>
      <!-- Teleport 到应用窗口：避开 .view 的 overflow 裁剪，定位与边界都以窗口为准 -->
      <Teleport to=".app-window">
        <div v-if="menuOpen" ref="menuPanel" class="popmenu row-menu" :style="menuStyle">
          <button class="popmenu-item" @click="onOpen">
            <Icon name="eye" :size="15" /> {{ item.isFolder ? '打开文件夹' : '打开预览' }}
          </button>
          <button class="popmenu-item" @click="onStar">
            <Icon name="star" :size="15" /> {{ isStarred ? '取消收藏' : '收藏' }}
          </button>
          <template v-if="!item.isFolder">
            <button class="popmenu-item" @click="emitAndClose('download', item)">
              <Icon name="download" :size="15" /> 下载
            </button>
            <button class="popmenu-item" @click="emitAndClose('share', item)">
              <Icon name="share" :size="15" /> 分享
            </button>
          </template>
          <button class="popmenu-item" @click="emitAndClose('rename', item)">
            <Icon name="pencil" :size="15" /> 重命名
          </button>
          <button class="popmenu-item" @click="emitAndClose('move', item)">
            <Icon name="folder" :size="15" /> 移动到…
          </button>
          <div class="popmenu-sep" />
          <button class="popmenu-item danger" @click="emitAndClose('delete', item)">
            <Icon name="trash" :size="15" /> 删除
          </button>
        </div>
      </Teleport>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { useFileStore, getTypeMeta, formatBytes } from '../../services/fileStore.js'
import { usePopover } from '../../composables/usePopover.js'

const props = defineProps({
  item: { type: Object, required: true },
  starred: { type: Boolean, default: undefined },
})
const emit = defineEmits(['preview', 'open-folder', 'star', 'rename', 'move', 'delete', 'download', 'share'])

const { childrenOf } = useFileStore()
const meta = computed(() => getTypeMeta(props.item))
const isStarred = computed(() =>
  props.starred !== undefined ? props.starred : Boolean(props.item.starred)
)

/* 更多操作浮层：fixed 定位 + 捕获阶段 pointerdown 判外部点击 + Escape 走浮层栈 */
const {
  open: menuOpen,
  style: menuStyle,
  triggerEl: menuTrigger,
  panelEl: menuPanel,
  toggle: toggleMenu,
  close: closeMenu,
} = usePopover({ placement: 'bottom-end' })

const count = computed(() => {
  if (!props.item.isFolder) return 0
  const { folders, files } = childrenOf(props.item.id)
  return folders.length + files.length
})

const metaText = computed(() => {
  if (props.item.isFolder) return count.value + ' 个项目'
  return formatBytes(props.item.sizeBytes) + ' · ' + (props.item.date || '')
})

function onRowClick() {
  closeMenu()
  if (props.item.isFolder) emit('open-folder', props.item)
  else emit('preview', props.item)
}
function onOpen() {
  onRowClick()
}
function onStar() {
  closeMenu()
  emit('star', props.item.id)
}
function emitAndClose(evt, payload) {
  closeMenu()
  emit(evt, payload)
}
</script>

<style scoped>
.file-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  margin-bottom: 8px;
  cursor: pointer;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease;
}
.file-row:hover {
  transform: translateY(-1.5px);
  box-shadow: var(--shadow-hover);
}
.file-row.menu-open {
  z-index: 70;
}
.row-tile {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.12);
}
.row-main {
  flex: 1;
  min-width: 0;
}
.row-name {
  font-size: var(--fs-lg);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.row-meta {
  font-size: var(--fs-sm);
  color: var(--text-3);
  margin-top: 3px;
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.row-icon {
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: var(--r-lg);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  flex: none;
  transition: transform var(--dur-2) var(--ease-apple);
}
/* 触控热区：视觉 28px → 可点区域 36px（≈屏幕 44px）；行间距 10px，不会与相邻按钮重叠 */
.row-icon::after {
  content: '';
  position: absolute;
  inset: -4px;
}
.row-icon:hover {
  background: var(--inset);
  color: var(--text-1);
}
.star-btn.active {
  color: var(--orange);
}
.row-icon:active {
  transform: scale(var(--press-scale));
}
.menu-wrap {
  position: relative;
  flex: none;
}
.row-menu {
  min-width: 156px;
}
</style>
