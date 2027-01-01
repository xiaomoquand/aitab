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
 * BlurText（沿用名称，瑞士规范禁用模糊）：逐字上浮 + 淡入聚焦到位。
 * 只用于页面标题，每页一处；间隔 12ms，最多前 8 个字符错峰。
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
  will-change: transform, opacity;
}
</style>
