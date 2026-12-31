<template>
  <component :is="tag" class="blur-text" :class="{ num }" aria-label="text">
    <span class="bt-word" v-for="(w, wi) in words" :key="wi" aria-hidden="true">
      <motion.span
        v-for="(ch, ci) in w.chars"
        :key="ci"
        class="bt-char"
        :variants="blurText.char"
        :custom="w.offset + ci"
        :initial="'initial'"
        :animate="'animate'"
      >{{ ch }}</motion.span>{{ w.space }}
    </span>
  </component>
</template>

<script setup>
/**
 * Blur Text（移植 React Bits 的 Blur Text，动效改用 motion-v）：
 * 逐字从模糊 + 轻微下移聚焦到位。只用于页面标题，每页一处。
 */
import { computed } from 'vue'
import { motion } from 'motion-v'
import { blurText } from '../../animation/presets.js'

const props = defineProps({
  text: { type: String, required: true },
  tag: { type: String, default: 'h2' },
  num: Boolean,
})

const words = computed(() => {
  let offset = 0
  return props.text.split(/(\s+)/).filter((p) => p !== '').map((part) => {
    if (/^\s+$/.test(part)) return { chars: [], space: '\u00A0', offset }
    const chars = [...part]
    const w = { chars, space: '', offset }
    offset += chars.length
    return w
  })
})
</script>

<style scoped>
.blur-text {
  display: inline-flex;
  flex-wrap: wrap;
}
.bt-word {
  display: inline-flex;
  white-space: pre;
}
.bt-char {
  display: inline-block;
  will-change: transform, filter, opacity;
}
</style>
