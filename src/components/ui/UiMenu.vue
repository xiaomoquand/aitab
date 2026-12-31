<template>
  <DropdownMenuRoot :open="open" :modal="false" @update:open="onUpdate">
    <DropdownMenuTrigger as-child>
      <slot name="trigger" />
    </DropdownMenuTrigger>
    <!-- 不用 AnimatePresence 包 Portal（Teleport 不是元素根，Vue 会告警）：
         关闭后延迟卸载，让退场动画在同一批元素上跑完 -->
    <DropdownMenuPortal v-if="rendered" to=".popper-layer" force-mount>
      <DropdownMenuContent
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
      >
        <motion.div
          class="ui-popper"
          :class="{ 'is-closed': !shown }"
          :initial="{ opacity: 0, scale: 0.96 }"
          :animate="shown ? { opacity: 1, scale: 1, transition: spring.snappy } : { opacity: 0, scale: 0.96, transition: tween.in }"
        >
          <slot />
        </motion.div>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<script setup>
/**
 * 下拉菜单：reka-ui DropdownMenu（方向键 / 首尾焦点 / 类型ahead / 外部点击）+ motion-v。
 * 菜单项用 <DropdownMenuItem class="ui-menu-item"> 直接书写。
 * 离场：缩放回 0.96 并淡出（tween.in 0.16s），结束后卸载。
 */
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent } from 'reka-ui'
import { motion } from 'motion-v'
import { spring, tween } from '../../animation/presets.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'

const props = defineProps({
  open: { type: Boolean, default: undefined },
  side: { type: String, default: 'bottom' },
  align: { type: String, default: 'end' },
  overlayId: { type: String, default: '' },
})
const emit = defineEmits(['update:open'])

const innerOpen = ref(false)
const rendered = ref(false)
const shown = computed(() => (props.open === undefined ? innerOpen.value : props.open))
let closeTimer = null
let uid = 0
let stackId = ''
function onUpdate(v) {
  innerOpen.value = v
  emit('update:open', v)
}
defineExpose({ close: () => onUpdate(false) })

watch(
  shown,
  (v) => {
    clearTimeout(closeTimer)
    if (v) {
      rendered.value = true
      stackId = props.overlayId || `menu-${++uid}`
      registerOverlay({ id: stackId, close: () => onUpdate(false) })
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
