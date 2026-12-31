<template>
  <div class="view motion-gallery">
    <header class="mg-head">
      <h2 class="page-title">动效组件库</h2>
      <p class="page-sub">24 组组件原样移植自 motion-studio，仅供核对（开发入口：?motion=1）</p>
    </header>

    <div class="mg-list">
      <section v-for="item in items" :key="item.id" class="mg-item">
        <p class="mg-title">
          <b>#{{ item.index }} {{ item.name }}</b>
          <span>{{ item.id }} · {{ item.category }}</span>
        </p>
        <div class="mg-stage">
          <MotionComp :comp="item.id" />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import MotionComp from '../motion/MotionComp.vue'
import { MOTION_LIBRARY } from '../motion/library.js'

const items = computed(() => Object.values(MOTION_LIBRARY).sort((a, b) => a.index - b.index))
</script>

<style scoped>
.motion-gallery {
  gap: 14px;
}
.mg-head {
  flex: none;
}
.mg-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 24px;
}
.mg-item {
  padding: 12px 14px 16px;
  border-radius: 18px;
  background: var(--card);
  border: 1px solid var(--glass-border);
}
.mg-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
  font-size: var(--fs-md);
  color: var(--text-3);
}
.mg-title b {
  font-size: var(--fs-lg);
  color: var(--text-1);
}
.mg-stage {
  display: flex;
  justify-content: center;
  padding: 6px 0;
}
</style>
