<template>
  <div class="layer">
    <div class="overlay-mask" @click="$emit('close')" />
    <aside ref="drawerEl" class="drawer history-drawer" :style="dragStyle">
      <header class="drawer-head" @pointerdown="drag.onPointerDown">
        <button class="icon-btn" title="关闭" aria-label="关闭" @click="$emit('close')">
          <Icon name="x" :size="18" />
        </button>
        <div class="dh-title">
          <span class="drawer-title">历史对话</span>
          <span v-if="items.length" class="dh-count">{{ items.length }}</span>
        </div>
        <div class="dh-actions">
          <button
            v-if="items.length"
            class="clear-btn"
            :class="{ confirm: confirmingClear }"
            :title="confirmingClear ? '再次点击确认清空全部' : '清空全部历史对话'"
            @click="onClearClick"
          >
            <Icon name="trash" :size="12" />
            <span>{{ confirmingClear ? '确认清空' : '清空' }}</span>
          </button>
          <button class="icon-btn" title="新对话" aria-label="新对话" @click="$emit('new-chat')">
            <Icon name="plus-square" :size="18" />
          </button>
        </div>
      </header>

      <div class="history-body">
        <div
          v-for="(item, idx) in items"
          :key="item.id"
          class="history-item card"
          :class="{ active: item.id === currentId }"
          :style="{ animationDelay: staggerDelay(idx) }"
          @click="$emit('select', item)"
        >
          <div class="hi-icon"><Icon name="message" :size="17" /></div>
          <div class="hi-main">
            <div class="hi-title-row">
              <p class="hi-title">{{ item.title }}</p>
              <span v-if="item.id === currentId" class="cur-tag">当前</span>
            </div>
            <span class="hi-preview">{{ item.preview || '暂无内容' }}</span>
          </div>
          <div class="hi-right">
            <span class="hi-time">{{ timeLabel(item) }}</span>
            <button class="hi-del" title="删除该对话" aria-label="删除该对话" @click.stop="$emit('delete', item.id)">
              <Icon name="trash" :size="14" />
            </button>
          </div>
        </div>
        <div v-if="!items.length" class="hi-empty">
          <div class="hi-empty-icon"><Icon name="clock" :size="32" color="var(--accent)" /></div>
          <p>暂无历史对话，去提问吧～</p>
          <span class="hi-empty-sub">完成的问答会自动保存在本机</span>
          <button class="btn btn-primary hi-start-btn" @click="$emit('new-chat')">去提问</button>
        </div>
      </div>
    </aside>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, onUnmounted } from 'vue'
import Icon from '../Icon.vue'
import { formatConvTime } from '../../composables/useAiChat.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'
import { useSheetDrag } from '../../composables/useSheetDrag.js'
import { staggerDelay } from '../../utils/stagger.js'

defineProps({
  items: { type: Array, default: () => [] },
  currentId: { type: [String, Number], default: null },
})
const emit = defineEmits(['close', 'select', 'delete', 'new-chat', 'clear'])

const confirmingClear = ref(false)
const drawerEl = ref(null)
let clearTimer = null

const OVERLAY_ID = 'ai-history-drawer'

/* 向右拖拽关闭（抽屉贴右侧，向左拖为关闭方向） */
const drag = useSheetDrag({ onClose: () => emit('close') })
// 注意：必须提到顶层，模板才会自动解包 computed ref；
// 直接写 :style="drag.style" 传的是 ref 对象，内联 transform 不会生效
const dragStyle = drag.style

onMounted(() => {
  registerOverlay({
    id: OVERLAY_ID,
    close: () => emit('close'),
    el: drawerEl.value,
    // 背景是 AI 页的 .view 滚动容器，打开抽屉时锁住，关闭后还原原值
    lockScroll: drawerEl.value?.closest('.view') || null,
  })
})

onBeforeUnmount(() => unregisterOverlay(OVERLAY_ID))

function timeLabel(item) {
  if (item.updatedAt) return formatConvTime(item.updatedAt)
  return item.time || ''
}

function onClearClick() {
  if (!confirmingClear.value) {
    confirmingClear.value = true
    clearTimeout(clearTimer)
    clearTimer = setTimeout(() => { confirmingClear.value = false }, 3000)
    return
  }
  clearTimeout(clearTimer)
  confirmingClear.value = false
  emit('clear')
}

onUnmounted(() => clearTimeout(clearTimer))
</script>

<style scoped>
.layer {
  position: absolute;
  inset: 0;
  z-index: 45;
}
.drawer-head {
  height: 58px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px;
  border-bottom: 1px solid var(--line);
  gap: 8px;
}
.dh-title {
  display: flex;
  align-items: center;
  gap: 7px;
  flex: 1;
  min-width: 0;
  margin-left: 6px;
}
.drawer-title {
  font-size: 15px;
  font-weight: 700;
}
.dh-count {
  font-size: var(--fs-sm);
  font-weight: 700;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 1px 7px;
  border-radius: 999px;
}
.dh-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: none;
}
.icon-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-2);
  transition: background 0.18s ease, color 0.18s ease;
  flex: none;
}
.icon-btn:hover {
  background: var(--inset);
  color: var(--accent);
}
.clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 9px;
  border-radius: 9px;
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--text-3);
  background: var(--inset);
  transition: transform var(--dur-2) var(--ease-apple), opacity var(--dur-2) var(--ease-apple);
}
.clear-btn:hover { color: var(--red); background: rgba(255, 59, 48, 0.1); }
.clear-btn.confirm {
  background: rgba(255, 59, 48, 0.16);
  color: var(--red);
}
.history-body {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.history-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  cursor: pointer;
  animation: rise 0.4s cubic-bezier(0.22, 1, 0.36, 1) both;
  border: 1px solid transparent;
}
.history-item:hover {
  transform: translateY(-1.5px);
  box-shadow: var(--shadow-hover);
}
.history-item:active { transform: scale(var(--press-scale)); }
.history-item.active {
  border-color: rgba(10, 132, 255, 0.42);
  background: linear-gradient(145deg, rgba(10, 132, 255, 0.1), rgba(10, 132, 255, 0.03)), var(--widget-top);
}
.hi-icon {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: var(--accent-soft);
  color: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.history-item.active .hi-icon {
  background: linear-gradient(135deg, var(--accent), var(--accent-deep));
  color: #fff;
}
.hi-main { flex: 1; min-width: 0; }
.hi-title-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.hi-title {
  font-size: var(--fs-lg);
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.cur-tag {
  font-size: var(--fs-2xs);
  font-weight: 700;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 1px 6px;
  border-radius: 999px;
  flex: none;
}
.hi-preview {
  display: block;
  font-size: var(--fs-sm);
  color: var(--text-3);
  margin-top: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hi-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  align-self: stretch;
  gap: 6px;
  flex: none;
}
.hi-time { font-size: var(--fs-sm); color: var(--text-3); }
.hi-del {
  position: relative;
  width: 26px;
  height: 26px;
  border-radius: var(--r-md);
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform var(--dur-2) var(--ease-apple), opacity var(--dur-2) var(--ease-apple);
}
/* 触控热区：视觉 26px → 可点区域 36px（≈屏幕 44px） */
.hi-del::after {
  content: '';
  position: absolute;
  inset: -5px;
}
.hi-del:hover { background: rgba(255, 59, 48, 0.12); color: var(--red); }
.hi-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  color: var(--text-2);
  font-size: var(--fs-lg);
  padding-bottom: 30px;
}
.hi-empty-icon {
  width: 64px;
  height: 64px;
  border-radius: 20px;
  background: var(--accent-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 4px;
}
.hi-empty-sub { font-size: var(--fs-sm); color: var(--text-3); }
.hi-start-btn { margin-top: 8px; height: 34px; font-size: var(--fs-lg); }
</style>
