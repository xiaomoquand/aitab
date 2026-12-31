<template>
  <TooltipRoot v-model:open="innerOpen" :default-open="defaultOpen" :delay-duration="delay">
    <TooltipTrigger as-child>
      <slot name="trigger" />
    </TooltipTrigger>
    <AnimatePresence>
      <TooltipPortal v-if="innerOpen" to=".popper-layer" force-mount>
        <TooltipContent
          class="ui-tooltip"
          force-mount
          position-strategy="absolute"
          :side="side"
          :side-offset="8"
          :avoid-collisions="true"
          :collision-padding="8"
        >
          <slot />
        </TooltipContent>
      </TooltipPortal>
    </AnimatePresence>
  </TooltipRoot>
</template>

<script setup>
/**
 * 气泡提示：reka-ui Tooltip（悬停 / 键盘聚焦触发）。
 * position-strategy=absolute + 传送到 .popper-layer：
 * 该层位于 .window-stage（带 transform: scale）之内，floating-ui 会按缩放系数换算坐标。
 */
import { TooltipRoot, TooltipTrigger, TooltipPortal, TooltipContent } from 'reka-ui'
import { ref, watch } from 'vue'
import { AnimatePresence } from 'motion-v'

const props = defineProps({
  open: { type: Boolean, default: undefined },
  defaultOpen: Boolean,
  delay: { type: Number, default: 400 },
  side: { type: String, default: 'top' },
})
/* 受控 open 可选；内部状态用于 AnimatePresence 的进出场 */
const innerOpen = ref(props.defaultOpen)
watch(() => props.open, (v) => { if (v !== undefined && innerOpen.value !== v) innerOpen.value = v })
</script>
