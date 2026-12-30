<template>
  <!-- 天气状况图标：优先使用 MultiWeather 同套 SVG，缺失类别回退到 Bootstrap Icons -->
  <span class="wico" :style="wrapStyle" aria-hidden="true">
    <img v-if="src" class="wico-img" :src="src" alt="" draggable="false" />
    <Icon v-else :name="fallback" size="1em" />
  </span>
</template>

<script setup>
import { computed } from 'vue'
import Icon from './Icon.vue'
import { weatherIconSrc, weatherIconFallback } from '../services/weatherIcons.js'

const props = defineProps({
  name: { type: String, default: 'cloud-sun' },
  size: { type: [Number, String], default: 24 },
  color: { type: String, default: '' },
})

const src = computed(() => weatherIconSrc(props.name))
const fallback = computed(() => weatherIconFallback(props.name))

const wrapStyle = computed(() => {
  const fontSize = typeof props.size === 'number' ? props.size + 'px' : props.size
  const style = { fontSize }
  if (props.color) style.color = props.color
  return style
})
</script>

<style scoped>
.wico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 1em;
  height: 1em;
  line-height: 1;
}
.wico-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
}
</style>
