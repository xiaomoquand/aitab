<template>
  <div class="file-row card" @click="onRowClick">
    <div class="row-tile" :style="{ background: meta.color }">
      <Icon :name="meta.icon" :size="20" color="var(--paper)" />
    </div>
    <div class="row-main">
      <p class="row-name t-body">{{ item.name }}</p>
      <span class="row-meta t-footnote num">{{ metaText }}</span>
    </div>
    <UiIconButton size="sm" class="star-btn" :class="{ active: isStarred }" :label="isStarred ? '取消收藏' : '收藏'" @click.stop="onStar">
      <Icon :name="isStarred ? 'star-fill' : 'star'" :size="16" />
    </UiIconButton>
    <UiMenu :open="menuOpen" overlay-id="file-row-menu" @update:open="menuOpen = $event">
      <template #trigger>
        <UiIconButton size="sm" label="更多操作" @click.stop>
          <Icon name="more-h" :size="16" />
        </UiIconButton>
      </template>
      <DropdownMenuItem class="ui-menu-item" @select="onOpen">
        <Icon name="eye" :size="15" /> {{ item.isFolder ? '打开文件夹' : '打开预览' }}
      </DropdownMenuItem>
      <DropdownMenuItem class="ui-menu-item" @select="onStar">
        <Icon name="star" :size="15" /> {{ isStarred ? '取消收藏' : '收藏' }}
      </DropdownMenuItem>
      <template v-if="!item.isFolder">
        <DropdownMenuItem class="ui-menu-item" @select="emitAndClose('download', item)">
          <Icon name="download" :size="15" /> 下载
        </DropdownMenuItem>
        <DropdownMenuItem class="ui-menu-item" @select="emitAndClose('share', item)">
          <Icon name="share" :size="15" /> 分享
        </DropdownMenuItem>
      </template>
      <DropdownMenuItem class="ui-menu-item" @select="emitAndClose('rename', item)">
        <Icon name="pencil" :size="15" /> 重命名
      </DropdownMenuItem>
      <DropdownMenuItem class="ui-menu-item" @select="emitAndClose('move', item)">
        <Icon name="folder" :size="15" /> 移动到…
      </DropdownMenuItem>
      <DropdownMenuSeparator class="ui-menu-sep" />
      <DropdownMenuItem class="ui-menu-item danger" @select="emitAndClose('delete', item)">
        <Icon name="trash" :size="15" /> 删除
      </DropdownMenuItem>
    </UiMenu>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import Icon from '../Icon.vue'
import UiIconButton from '../ui/UiIconButton.vue'
import UiMenu from '../ui/UiMenu.vue'
import { useFileStore, getTypeMeta, formatBytes } from '../../services/fileStore.js'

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

/* 「更多操作」：reka-ui DropdownMenu（方向键 / Esc / 外部点击关闭），浮层入栈由 UiMenu 处理 */
const menuOpen = ref(false)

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
  menuOpen.value = false
  if (props.item.isFolder) emit('open-folder', props.item)
  else emit('preview', props.item)
}
function onOpen() {
  onRowClick()
}
function onStar() {
  menuOpen.value = false
  emit('star', props.item.id)
}
function emitAndClose(evt, payload) {
  menuOpen.value = false
  emit(evt, payload)
}
</script>

<style scoped>
/* 行：40 图标 + 上下 12 = 64 高；左右各 12 内边距，与文件夹卡片同一套几何 */
.file-row {
  display: flex;
  align-items: center;
  gap: var(--g3);
  padding: var(--g3);
  cursor: pointer;
  border-radius: var(--r-xl);
  transition: background var(--dur-1) var(--ease-out-quart), transform var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .file-row:hover {
    background: var(--paper-3);
  }
}
.file-row:active {
  transform: scale(var(--press-scale));
}
.row-tile {
  width: 40px;
  height: 40px;
  border-radius: var(--r-xl);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.row-main {
  flex: 1;
  min-width: 0;
}
.row-name {
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.row-meta {
  color: var(--text-3);
  margin-top: var(--gh);
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.star-btn.active {
  color: var(--accent-text);
}
/* 两个图标按钮之间留半步，避免热区重叠 */
.star-btn {
  margin-right: var(--gh);
}
</style>
