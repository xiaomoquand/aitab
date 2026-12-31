<template>
  <DialogRoot :open="open" :modal="true" @update:open="onUpdate">
    <AnimatePresence>
      <DialogPortal v-if="open" to=".app-window" force-mount>
        <DialogOverlay class="ui-overlay-anchor" force-mount>
          <motion.div class="ui-overlay" v-bind="variants.overlay" @click="onBackdrop" />
        </DialogOverlay>
        <DialogContent class="ui-dialog" force-mount :aria-describedby="describedby">
          <motion.div class="ui-dialog-card" :class="{ alert }" v-bind="variants.dialog">
            <button v-if="closable && !alert" class="ui-iconbtn ui-dialog-close" type="button" aria-label="关闭" @click="onUpdate(false)">
              <Icon name="x" :size="16" />
            </button>
            <DialogTitle class="ui-dialog-title">
              <slot name="title">{{ title }}</slot>
            </DialogTitle>
            <DialogDescription :id="describedby" class="ui-dialog-desc" :class="{ 'sr-only': alert || (!description && !$slots.description) }">
              <slot name="description">{{ description }}</slot>
            </DialogDescription>
            <div v-if="$slots.default" class="ui-dialog-body">
              <slot />
            </div>
            <div v-if="$slots.actions" class="ui-dialog-actions">
              <slot name="actions" />
            </div>
          </motion.div>
        </DialogContent>
      </DialogPortal>
    </AnimatePresence>
  </DialogRoot>
</template>

<script setup>
/**
 * 对话框：reka-ui Dialog（焦点圈定 / 读屏播报 / Esc）+ motion-v。
 * - alert 模式：Apple Alert 排版（标题 + 说明居中，按钮等分贴底，中间分隔线）
 * - 普通模式：右上角关闭，正文 + 底部操作区
 * modal=false：遮罩层本身覆盖整个窗口拦截点击，背景不置灰禁用；
 * Esc 统一走项目的浮层栈（只关最上层）。
 */
import { ref, watch, onBeforeUnmount } from 'vue'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from 'reka-ui'
import { motion, AnimatePresence } from 'motion-v'
import { variants } from '../../animation/presets.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'
import Icon from '../Icon.vue'

const props = defineProps({
  open: { type: Boolean, default: undefined },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  alert: Boolean,
  closable: { type: Boolean, default: true },
  closeOnBackdrop: { type: Boolean, default: true },
  overlayId: { type: String, default: '' },
})
const emit = defineEmits(['update:open'])

const innerOpen = ref(false)
let uid = 0
let stackId = ''
function isOpen() {
  return props.open === undefined ? innerOpen.value : props.open
}
function onUpdate(v) {
  innerOpen.value = v
  emit('update:open', v)
}
function onBackdrop() {
  if (props.closeOnBackdrop) onUpdate(false)
}
const describedby = `ui-dialog-desc-${Math.random().toString(36).slice(2, 8)}`

watch(
  isOpen,
  (v) => {
    if (v) {
      stackId = props.overlayId || `dialog-${++uid}`
      const el = document.querySelector('.ui-dialog-card')
      registerOverlay({ id: stackId, close: () => onUpdate(false), el })
    } else if (stackId) {
      unregisterOverlay(stackId)
      stackId = ''
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => stackId && unregisterOverlay(stackId))
</script>

<style>
.ui-overlay-anchor {
  position: absolute;
  inset: 0;
  outline: none;
  pointer-events: none;
}
.ui-overlay-anchor .ui-overlay {
  pointer-events: auto;
}
/* 容器不接收指针事件：点击落在遮罩上才算「外部」，由 reka 的 pointer-down-outside 关闭 */
.ui-dialog {
  outline: none;
  pointer-events: none !important;
}
.ui-dialog > * {
  pointer-events: auto;
}
.ui-dialog-close {
  position: absolute;
  top: var(--g2);
  right: var(--g2);
}
.ui-dialog-body {
  margin-top: var(--g3);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
