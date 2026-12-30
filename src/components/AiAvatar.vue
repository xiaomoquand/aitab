<template>
  <span class="ai-avatar-box" :style="boxStyle">
    <img v-if="avatar" class="aa-img" :src="avatar" alt="AI 头像" draggable="false" />
    <Icon v-else name="bot" :size="iconSize" color="#fff" />
  </span>
</template>

<script setup>
/* AI 助手头像：设置里可自定义上传图片，未设置时显示默认渐变机器人图标 */
import { computed } from 'vue'
import Icon from './Icon.vue'
import { useSettings } from '../composables/useSettings.js'

const props = defineProps({
  size: { type: Number, default: 32 },
  // 传入 src 可覆盖设置中的头像（例如设置页实时预览）；不传时读取 settings.ai.avatar
  src: { type: String, default: undefined },
})

const { settings } = useSettings()
const avatar = computed(() => (props.src !== undefined ? props.src : settings.ai.avatar))
const iconSize = computed(() => Math.round(props.size * 0.56))
const boxStyle = computed(() => ({
  width: props.size + 'px',
  height: props.size + 'px',
  borderRadius: Math.max(8, Math.round(props.size * 0.31)) + 'px',
}))
</script>

<style scoped>
.ai-avatar-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  overflow: hidden;
  background: linear-gradient(135deg, var(--accent), var(--teal));
  box-shadow: 0 4px 12px rgba(10, 132, 255, 0.28);
}
.aa-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
</style>
