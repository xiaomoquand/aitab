<template>
  <DropdownMenuRoot :open="open" :modal="false" @update:open="onUpdate">
    <DropdownMenuTrigger as-child>
      <slot name="trigger" />
    </DropdownMenuTrigger>
    <AnimatePresence>
      <DropdownMenuPortal v-if="open" to=".popper-layer" force-mount>
        <DropdownMenuContent
          class="ui-popper-anchor"
          force-mount
          position-strategy="absolute"
          :side="side"
          :align="align"
          :side-offset="8"
          :avoid-collisions="true"
          :collision-padding="8"
          :style="{ zIndex: 'var(--z-menu)' }"
        >
          <motion.div class="ui-popper" v-bind="variants.popper">
            <slot />
          </motion.div>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AnimatePresence>
  </DropdownMenuRoot>
</template>

<script setup>
/**
 * 下拉菜单：reka-ui DropdownMenu（方向键 / 首尾焦点 / 类型ahead / 外部点击）+ motion-v。
 * 菜单项用 <DropdownMenuItem class="ui-menu-item"> 直接书写。
 */
import { ref, watch, onBeforeUnmount } from 'vue'
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent } from 'reka-ui'
import { motion, AnimatePresence } from 'motion-v'
import { variants } from '../../animation/presets.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'

const props = defineProps({
  open: { type: Boolean, default: undefined },
  side: { type: String, default: 'bottom' },
  align: { type: String, default: 'end' },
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
defineExpose({ close: () => onUpdate(false) })

watch(
  isOpen,
  (v) => {
    if (v) {
      stackId = props.overlayId || `menu-${++uid}`
      registerOverlay({ id: stackId, close: () => onUpdate(false) })
    } else if (stackId) {
      unregisterOverlay(stackId)
      stackId = ''
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => stackId && unregisterOverlay(stackId))
</script>
