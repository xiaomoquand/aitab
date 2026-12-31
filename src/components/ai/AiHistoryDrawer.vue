<template>
  <div class="layer">
    <motion.div class="overlay-mask" v-bind="variants.overlay" @click="$emit('close')" />
    <!-- 拖拽位移作用在包裹层上，与抽屉自身的入场动画互不覆盖 -->
    <div ref="drawerEl" class="drag-wrap" :style="dragStyle">
      <motion.aside class="drawer history-drawer" v-bind="variants.drawer" @click.stop>
        <header class="drawer-head" @pointerdown="drag.onPointerDown">
          <UiIconButton label="关闭" @click="$emit('close')">
            <Icon name="x" :size="18" />
          </UiIconButton>
          <div class="dh-title">
            <span class="drawer-title">历史对话</span>
            <span v-if="items.length" class="dh-count">{{ items.length }}</span>
          </div>
          <div class="dh-actions">
            <UiButton
              v-if="items.length"
              size="sm"
              variant="plain"
              class="clear-btn"
              :class="{ confirm: confirmingClear }"
              :title="confirmingClear ? '再次点击确认清空全部' : '清空全部历史对话'"
              @click="onClearClick"
            >
              <template #icon><Icon name="trash" :size="13" /></template>
              <span>{{ confirmingClear ? '确认清空' : '清空' }}</span>
            </UiButton>
            <UiIconButton label="新对话" @click="$emit('new-chat')">
              <Icon name="plus-square" :size="18" />
            </UiIconButton>
          </div>
        </header>

        <div class="history-body">
          <motion.div
            v-for="(item, idx) in items"
            :key="item.id"
            class="history-item"
            :class="{ active: item.id === currentId }"
            v-bind="rise(idx)"
            :while-press="{ scale: 0.98 }"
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
              <UiIconButton class="hi-del" size="sm" label="删除该对话" @click.stop="$emit('delete', item.id)">
                <Icon name="trash" :size="14" />
              </UiIconButton>
            </div>
          </motion.div>
          <div v-if="!items.length" class="hi-empty">
            <div class="hi-empty-icon"><Icon name="clock" :size="32" color="var(--accent)" /></div>
            <p>暂无历史对话，去提问吧～</p>
            <span class="hi-empty-sub">完成的问答会自动保存在本机</span>
            <UiButton variant="primary" class="hi-start-btn" @click="$emit('new-chat')">去提问</UiButton>
          </div>
        </div>
      </motion.aside>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, onUnmounted } from 'vue'
import { motion } from 'motion-v'
import Icon from '../Icon.vue'
import UiButton from '../ui/UiButton.vue'
import UiIconButton from '../ui/UiIconButton.vue'
import { spring, variants } from '../../animation/presets.js'
import { formatConvTime } from '../../composables/useAiChat.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'
import { useSheetDrag } from '../../composables/useSheetDrag.js'

defineProps({
  items: { type: Array, default: () => [] },
  currentId: { type: [String, Number], default: null },
})
const emit = defineEmits(['close', 'select', 'delete', 'new-chat', 'clear'])

function rise(i = 0) {
  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0, transition: { ...spring.snappy, delay: i * 0.03 } },
  }
}

const confirmingClear = ref(false)
const drawerEl = ref(null)
let clearTimer = null

const OVERLAY_ID = 'ai-history-drawer'

/* 向左拖拽关闭（抽屉贴右侧） */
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
/* 与文件预览抽屉同一层：从内容区顶边开始，不遮顶栏品牌胶囊与窗口按钮 */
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
.history-drawer {
  width: 100%;
}
.drawer-head {
  height: var(--bar-h);
  flex: none;
  display: grid;
  grid-template-columns: var(--bar-h) 1fr auto;
  align-items: center;
  gap: var(--g2);
  padding: 0 var(--g2);
  border-bottom: 1px solid var(--line);
  touch-action: pan-y;
}
.dh-title {
  display: flex;
  align-items: center;
  justify-content: center;
  justify-self: center;
  gap: var(--g2);
  min-width: 0;
}
.drawer-title {
  font-size: var(--t-body);
  font-weight: var(--fw-semibold);
  color: var(--text-1);
  white-space: nowrap;
}
.dh-count {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-bold);
  color: var(--accent-text);
  background: var(--accent-soft);
  padding: 0 var(--g2);
  border-radius: var(--r-pill);
  font-variant-numeric: tabular-nums;
}
.dh-actions {
  display: flex;
  align-items: center;
  gap: var(--g1);
  justify-self: end;
}
.clear-btn.confirm {
  color: var(--red);
  background: rgba(255, 59, 48, 0.12);
}
.history-body {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding: var(--g4);
  display: flex;
  flex-direction: column;
  gap: var(--g2);
}
.history-item {
  display: flex;
  align-items: center;
  gap: var(--g3);
  padding: var(--g3);
  border-radius: var(--r-2xl);
  background: var(--surface);
  border: 1px solid var(--line);
  cursor: pointer;
  transition: background var(--dur-2) ease, border-color var(--dur-2) ease, box-shadow var(--dur-2) ease;
}
.history-item:hover {
  box-shadow: var(--shadow-hover);
}
.history-item.active {
  border-color: rgba(10, 132, 255, 0.42);
  background: linear-gradient(145deg, rgba(10, 132, 255, 0.1), rgba(10, 132, 255, 0.03)), var(--widget-top);
}
.hi-icon {
  width: 32px;
  height: 32px;
  border-radius: var(--r-md);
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
.hi-title-row { display: flex; align-items: center; gap: var(--g2); min-width: 0; }
.hi-title {
  margin: 0;
  font-size: var(--t-body);
  line-height: var(--lh-body);
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.cur-tag {
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  font-weight: var(--fw-bold);
  color: var(--accent-text);
  background: var(--accent-soft);
  padding: 0 var(--g2);
  border-radius: var(--r-pill);
  flex: none;
}
.hi-preview {
  display: block;
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
  margin-top: var(--gh);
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
  gap: var(--g1);
  flex: none;
}
.hi-time {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
  white-space: nowrap;
}
.hi-del {
  margin: calc(var(--g1) * -1) calc(var(--g1) * -1) calc(var(--g1) * -1) 0;
  color: var(--text-3);
}
.hi-del:hover {
  background: rgba(255, 59, 48, 0.12);
  color: var(--red);
}
.hi-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--g2);
  color: var(--text-2);
  font-size: var(--t-body);
  line-height: var(--lh-body);
  padding-bottom: var(--g8);
  text-align: center;
}
.hi-empty p { margin: 0; }
.hi-empty-icon {
  width: 64px;
  height: 64px;
  border-radius: var(--r-3xl);
  background: var(--accent-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--g1);
}
.hi-empty-sub { font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3); }
.hi-start-btn { margin-top: var(--g2); }
</style>
