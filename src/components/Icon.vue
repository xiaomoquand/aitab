<template>
  <i
    class="bi icon-bi"
    :class="'bi-' + iconName"
    :style="iconStyle"
    aria-hidden="true"
  />
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 22 },
  color: { type: String, default: '' },
  // 兼容旧调用：字体图标没有描边宽度
  stroke: { type: [Number, String], default: 1.8 },
})

/* 应用语义名 → Bootstrap Icons（bootstrap-icons 包，MIT）图标名。
   所有图标均来自图标库字体，不再手绘 SVG。 */
const BI_MAP = {
  logo: 'mortarboard-fill',
  folder: 'folder-fill',
  sparkles: 'stars',
  grid: 'grid-fill',
  gear: 'gear-fill',
  minus: 'dash-lg',
  x: 'x-lg',
  search: 'search',
  star: 'star',
  'star-fill': 'star-fill',
  'chevron-right': 'chevron-right',
  'chevron-left': 'chevron-left',
  'chevron-down': 'chevron-down',
  'chevron-up': 'chevron-up',
  'more-h': 'three-dots',
  share: 'box-arrow-up',
  download: 'download',
  pencil: 'pencil-fill',
  trash: 'trash3-fill',
  'arrow-left': 'arrow-left',
  list: 'list-ul',
  clock: 'clock-fill',
  info: 'info-circle-fill',
  file: 'file-earmark-fill',
  'file-doc': 'file-earmark-text-fill',
  'file-image': 'file-earmark-image-fill',
  'file-video': 'file-earmark-play-fill',
  'file-audio': 'file-earmark-music-fill',
  audio: 'file-earmark-music-fill',
  'file-zip': 'file-earmark-zip-fill',
  plus: 'plus-lg',
  'plus-square': 'plus-square-fill',
  mic: 'mic-fill',
  send: 'send-fill',
  stop: 'stop-fill',
  bot: 'robot',
  'thumb-up': 'hand-thumbs-up-fill',
  'thumb-down': 'hand-thumbs-down-fill',
  copy: 'copy',
  refresh: 'arrow-clockwise',
  paperclip: 'paperclip',
  dice: 'dice-5-fill',
  timer: 'stopwatch-fill',
  calendar: 'calendar3',
  camera: 'camera-fill',
  video: 'camera-video-fill',
  calculator: 'calculator-fill',
  'check-circle': 'check-circle-fill',
  check: 'check-lg',
  bell: 'bell-fill',
  volume: 'volume-up-fill',
  'volume-off': 'volume-mute-fill',
  palette: 'palette-fill',
  moon: 'moon-stars-fill',
  sun: 'sun-fill',
  monitor: 'display-fill',
  shield: 'shield-fill-check',
  message: 'chat-dots-fill',
  image: 'image-fill',
  warning: 'exclamation-triangle-fill',
  hourglass: 'hourglass-split',
  lightbulb: 'lightbulb-fill',
  wifi: 'wifi',
  globe: 'globe2',
  wand: 'magic',
  pin: 'geo-alt-fill',
  'pin-angle': 'pin-angle-fill',
  home: 'house-door-fill',
  'cloud-sun': 'cloud-sun-fill',
  cloud: 'cloud-fill',
  'cloud-rain': 'cloud-rain-fill',
  'cloud-snow': 'cloud-snow-fill',
  'cloud-lightning': 'cloud-lightning-fill',
  'cloud-fog': 'cloud-fog2-fill',
  droplet: 'droplet-fill',
  key: 'key-fill',
  'folder-plus': 'folder-plus',
  upload: 'upload',
  play: 'play-fill',
  pause: 'pause-fill',
  users: 'people-fill',
  eye: 'eye-fill',
  'eye-off': 'eye-slash-fill',
  expand: 'fullscreen',
  shrink: 'fullscreen-exit',
  error: 'exclamation-circle-fill',
  success: 'check-circle-fill',
  pc: 'pc-display',
  hdd: 'hdd-fill',
  usb: 'usb-drive',
  'hdd-network': 'hdd-network-fill',
  disc: 'disc-fill',
  duty: 'calendar-check-fill',
  eraser: 'eraser-fill',
}

const iconName = computed(() => BI_MAP[props.name] || props.name)

const iconStyle = computed(() => {
  const fontSize = typeof props.size === 'number' ? `${props.size}px` : props.size
  const style = { fontSize }
  if (props.color) style.color = props.color
  // 品牌图标默认使用主题强调色（品牌自身没有专属图标，改用图标库的学士帽）
  else if (props.name === 'logo') style.color = 'var(--accent, #0a84ff)'
  return style
})
</script>

<style scoped>
.icon-bi {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  font-style: normal;
  line-height: 1;
  vertical-align: -0.125em;
}
</style>
