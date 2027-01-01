<template>
  <SwitchRoot
    class="ui-switch"
    :class="{ sm }"
    :model-value="model"
    :disabled="disabled"
    :aria-label="label"
    @update:model-value="model = $event"
  >
    <SwitchThumb class="ui-switch-thumb" as-child>
      <motion.span :animate="{ x: model ? thumbTravel : 0 }" :transition="spring.snappy" />
    </SwitchThumb>
  </SwitchRoot>
</template>

<script setup>
/**
 * 开关：reka-ui SwitchRoot（键盘 / 读屏 / 表单）+ motion-v 驱动滑块。
 * 只位移 transform（不改宽度），曲线取瑞士风缓出、无回弹。
 */
import { computed } from 'vue'
import { SwitchRoot, SwitchThumb } from 'reka-ui'
import { motion } from 'motion-v'
import { spring } from '../../animation/presets.js'

const model = defineModel({ type: Boolean, default: false })
const props = defineProps({
  label: { type: String, default: '' },
  disabled: Boolean,
  sm: Boolean,
})
/* 容器 44/36、内边距 2、滑块定宽 22（只做 transform 位移，不做宽度动画）：默认档 40-22 留 2px 余量取 16，小号档 32-22=10 */
const thumbTravel = computed(() => (props.sm ? 10 : 16))
</script>

<style scoped>
.ui-switch.sm {
  --_w: 36px;
  --_h: 22px;
  --_t: 18px;
}
</style>
