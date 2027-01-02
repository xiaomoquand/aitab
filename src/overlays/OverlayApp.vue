<template>
  <RollCallOverlay v-if="overlay === 'rollcall'" />
  <TimerOverlay v-else-if="overlay === 'timer'" />
  <ScreenOverlay v-else-if="overlay === 'screen'" />
</template>

<script setup>
/* 桌面浮层入口：主进程以 ?overlay=rollcall|timer|screen 加载同一个前端产物，
   只挂载对应的小组件，不启动主界面（App.vue）。 */
import RollCallOverlay from './RollCallOverlay.vue'
import TimerOverlay from './TimerOverlay.vue'
import ScreenOverlay from './ScreenOverlay.vue'

defineProps({
  overlay: { type: String, default: '' },
})
</script>
