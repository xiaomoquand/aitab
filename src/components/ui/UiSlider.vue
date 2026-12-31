<template>
  <SliderRoot
    class="ui-slider"
    :model-value="Array.isArray(model) ? model : [model]"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    :aria-label="label"
    @update:model-value="onUpdate"
  >
    <SliderTrack class="ui-slider-track">
      <SliderRange class="ui-slider-range" />
    </SliderTrack>
    <SliderThumb v-for="(_, i) in (Array.isArray(model) ? model : [model])" :key="i" class="ui-slider-thumb" />
  </SliderRoot>
</template>

<script setup>
/** 滑块：reka-ui Slider（键盘 / 指针拖动 1:1 跟手，不做动画——跟手过程必须连续） */
import { SliderRoot, SliderTrack, SliderRange, SliderThumb } from 'reka-ui'

const props = defineProps({
  min: { type: Number, default: 0 },
  max: { type: Number, default: 100 },
  step: { type: Number, default: 1 },
  disabled: Boolean,
  label: { type: String, default: '' },
})
const model = defineModel({ type: [Number, Array], default: 0 })
const emit = defineEmits(['change'])

function onUpdate(v) {
  const next = Array.isArray(model.value) ? v : v[0]
  model.value = next
  emit('change', next)
}
</script>
