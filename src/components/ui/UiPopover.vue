<template>
  <PopoverRoot :open="open" :default-open="defaultOpen" :modal="false" @update:open="onUpdate">
    <!-- 可选自定义锚点：传了 anchor（真实元素）时按该元素定位，而不是触发按钮 -->
    <PopoverAnchor v-if="anchor" :reference="anchor" as="span" class="ui-popper-anchor-ref" aria-hidden="true" />
    <PopoverTrigger as-child>
      <slot name="trigger" :toggle="toggle" />
    </PopoverTrigger>
    <!-- 关闭后延迟卸载，退场动画在同一批元素上跑完（Portal 不能用 AnimatePresence 包） -->
    <PopoverPortal v-if="rendered" to=".popper-layer" force-mount>
      <PopoverContent
        class="ui-popper-anchor"
        :class="{ 'is-closed': !shown }"
        force-mount
        position-strategy="absolute"
        :side="side"
        :align="align"
        :side-offset="8"
        :avoid-collisions="true"
        :collision-padding="8"
        :style="{ zIndex: 'var(--z-menu)' }"
        @interact-outside="(e) => $emit('interact-outside', e)"
      >
        <motion.div
          class="ui-popper"
          :class="{ 'is-closed': !shown }"
          :initial="{ opacity: 0, scale: 0.96 }"
          :animate="shown ? { opacity: 1, scale: 1, transition: spring.snappy } : { opacity: 0, scale: 0.96, transition: tween.in }"
        >
          <slot />
        </motion.div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<script setup>
/**
 * 气泡面板：reka-ui Popover（焦点管理 / 外部点击 / 定位）+ motion-v 进出场。
 * 锚定触发元素：transform-origin 由 reka 提供（贴着触发边的那一侧）。
 */
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent, PopoverAnchor } from 'reka-ui'
import { motion } from 'motion-v'
import { spring, tween } from '../../animation/presets.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'

const props = defineProps({
  open: { type: Boolean, default: undefined },
  defaultOpen: Boolean,
  side: { type: String, default: 'bottom' },
  align: { type: String, default: 'end' },
  overlayId: { type: String, default: '' },
  /** 可选锚点元素（真实 DOM）：传入后气泡按该元素对齐，而不是触发按钮 */
  anchor: { type: [Object, Function], default: null },
})
const emit = defineEmits(['update:open', 'interact-outside'])

const innerOpen = ref(props.defaultOpen)
const rendered = ref(false)
let closeTimer = null
let uid = 0
const shown = computed(() => (props.open === undefined ? innerOpen.value : props.open))
function setOpen(v) {
  innerOpen.value = v
  emit('update:open', v)
}
function onUpdate(v) {
  setOpen(v)
}
function toggle() {
  setOpen(!shown.value)
}
defineExpose({ toggle, close: () => setOpen(false) })

/* 进入项目浮层栈：Escape 只关最上层 */
let stackId = ''
watch(
  shown,
  (v) => {
    clearTimeout(closeTimer)
    if (v) {
      rendered.value = true
      stackId = props.overlayId || `popover-${++uid}`
      registerOverlay({ id: stackId, close: () => setOpen(false) })
    } else {
      if (stackId) {
        unregisterOverlay(stackId)
        stackId = ''
      }
      closeTimer = setTimeout(() => { rendered.value = false }, 180)
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  clearTimeout(closeTimer)
  if (stackId) unregisterOverlay(stackId)
})
</script>

<style>
.ui-popper-anchor-ref {
  display: none;
}
.ui-popper-anchor {
  outline: none;
}
.ui-popper-anchor .ui-popper {
  transform-origin: var(--reka-popper-transform-origin, center);
}
</style>
