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
      <motion.span :animate="{ x: model ? thumbTravel : 0, width: model ? 26 : 22 }" :transition="spring.bouncy" />
    </SwitchThumb>
  </SwitchRoot>
</template>

<script setup>
/**
 * 开关：reka-ui SwitchRoot（键盘 / 读屏 / 表单）+ motion-v 弹簧驱动滑块。
 * 滑块从当前值起播，可随时被下一次切换打断——不会从头重放。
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
const thumbTravel = computed(() => (props.sm ? 14 : 18))
</script>

<style scoped>
.ui-switch.sm {
  --_w: 36px;
  --_h: 22px;
  --_t: 18px;
}
</style>
