<template>
  <PopoverRoot :open="open" :default-open="defaultOpen" :modal="false" @update:open="onUpdate">
    <PopoverTrigger as-child>
      <slot name="trigger" :toggle="toggle" />
    </PopoverTrigger>
    <AnimatePresence>
      <PopoverPortal v-if="open" to=".popper-layer" force-mount>
        <PopoverContent
          class="ui-popper-anchor"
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
          <motion.div class="ui-popper" v-bind="variants.popper">
            <slot />
          </motion.div>
        </PopoverContent>
      </PopoverPortal>
    </AnimatePresence>
  </PopoverRoot>
</template>

<script setup>
/**
 * 气泡面板：reka-ui Popover（焦点管理 / 外部点击 / 定位）+ motion-v 进出场。
 * 锚定触发元素：transform-origin 由 reka 提供（贴着触发边的那一侧）。
 */
import { ref, watch, onBeforeUnmount } from 'vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { motion, AnimatePresence } from 'motion-v'
import { variants } from '../../animation/presets.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'

const props = defineProps({
  open: { type: Boolean, default: undefined },
  defaultOpen: Boolean,
  side: { type: String, default: 'bottom' },
  align: { type: String, default: 'end' },
  overlayId: { type: String, default: '' },
})
const emit = defineEmits(['update:open', 'interact-outside'])

const innerOpen = ref(props.defaultOpen)
let uid = 0
const isOpen = () => (props.open === undefined ? innerOpen.value : props.open)
function setOpen(v) {
  innerOpen.value = v
  emit('update:open', v)
}
function onUpdate(v) {
  setOpen(v)
}
function toggle() {
  setOpen(!isOpen())
}
defineExpose({ toggle, close: () => setOpen(false) })

/* 进入项目浮层栈：Escape 只关最上层 */
let stackId = ''
watch(
  () => isOpen(),
  (v) => {
    if (v) {
      stackId = props.overlayId || `popover-${++uid}`
      registerOverlay({ id: stackId, close: () => setOpen(false) })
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
.ui-popper-anchor {
  outline: none;
}
.ui-popper-anchor .ui-popper {
  transform-origin: var(--reka-popper-transform-origin, center);
}
</style>
