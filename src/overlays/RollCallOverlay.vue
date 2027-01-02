<template>
  <RollCallFlash :flash="flash" />
</template>

<script setup>
/* 屏幕正中的抽号结果浮层：独立透明窗口（鼠标穿透、不抢焦点），
   主进程推送 { type:'rollcall', flash } 后展示 5 秒自动收起。 */
import { ref, onMounted, onBeforeUnmount } from 'vue'
import RollCallFlash from '../components/RollCallFlash.vue'

const flash = ref(null)
let hideTimer = 0

function onData(d) {
  if (!d || d.type !== 'rollcall' || !d.flash) return
  flash.value = d.flash
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => { flash.value = null }, 5000)
}

onMounted(() => {
  try { window.aitab?.onOverlayData?.(onData) } catch {}
})
onBeforeUnmount(() => {
  clearTimeout(hideTimer)
})
</script>
