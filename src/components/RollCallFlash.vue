<template>
  <Teleport to="body">
    <Transition name="rcf">
      <div v-if="flash" :key="flash.ts" class="rcf-layer" aria-live="assertive">
        <div class="rcf-card" role="status">
          <p class="rcf-kicker">
            <Icon name="dice" :size="13" />
            <span>随机点名</span>
          </p>
          <template v-if="flash.showName">
            <div class="rcf-name">{{ flash.name }}</div>
            <div class="rcf-sub num">{{ flash.num }} 号</div>
          </template>
          <div v-else class="rcf-num">
            <b class="num">{{ flash.num }}</b><small>号</small>
          </div>
          <p class="rcf-meta">
            <span>第 <b class="num">{{ flash.count }}</b> 次抽中</span>
            <i aria-hidden="true"></i>
            <span>概率 <b class="num">{{ flash.pct }}</b></span>
          </p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import Icon from './Icon.vue'

/* 点名悬浮框：桌宠菜单「快捷抽号」触发后，屏幕正中短暂展示抽中结果。
   样式遵循 Swiss × iOS 扁平：纸面底 + 墨色发丝边框 + 等宽粗数字，整体 80% 不透明；
   位置、层级、5 秒自动消失由 App.vue 控制（传入 flash 对象，null 即隐藏）。 */
defineProps({
  flash: { type: Object, default: null },
})
</script>

<style scoped>
.rcf-layer {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  place-items: center;
  padding: 24px;
  pointer-events: none;
}
.rcf-card {
  min-width: 260px;
  max-width: min(76vw, 560px);
  padding: 26px 44px 22px;
  border-radius: var(--r-4xl);
  background: var(--paper);
  background: color-mix(in srgb, var(--paper) 80%, transparent);
  border: 1px solid var(--rule-strong);
  border-color: color-mix(in srgb, var(--rule-strong) 80%, transparent);
  color: var(--ink);
  font-family: var(--font-sans);
  text-align: center;
  box-shadow: none;
}
.rcf-kicker {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 0 0 10px;
  font-size: var(--t-micro, 11px);
  line-height: 1.2;
  font-weight: var(--fw-semibold, 600);
  letter-spacing: 0.1em;
  color: var(--accent-text);
}
.rcf-num {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 6px;
  line-height: 0.95;
  color: var(--ink);
}
.rcf-num b {
  font-size: clamp(68px, 10vw, 118px);
  font-weight: 800;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
}
.rcf-num small {
  font-size: clamp(18px, 2vw, 24px);
  font-weight: var(--fw-semibold, 600);
  color: var(--ink-2);
}
.rcf-name {
  font-size: clamp(52px, 8vw, 92px);
  line-height: 1.05;
  font-weight: 800;
  letter-spacing: 0.01em;
  color: var(--ink);
  word-break: break-all;
}
.rcf-sub {
  margin-top: 4px;
  font-size: var(--t-callout, 15px);
  font-weight: var(--fw-semibold, 600);
  color: var(--ink-2);
  font-variant-numeric: tabular-nums;
}
.rcf-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin: 14px 0 0;
  font-size: var(--t-footnote, 12px);
  line-height: 1.3;
  color: var(--ink-2);
  white-space: nowrap;
}
.rcf-meta b {
  font-weight: 700;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.rcf-meta i {
  width: 1px;
  height: 11px;
  background: var(--rule);
}
.rcf-enter-active {
  transition: opacity 200ms var(--ease-out), transform 220ms var(--ease-out);
}
.rcf-leave-active {
  transition: opacity 260ms var(--ease-out), transform 260ms var(--ease-out);
}
.rcf-enter-from,
.rcf-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.96);
}
@media (prefers-reduced-motion: reduce) {
  .rcf-enter-active,
  .rcf-leave-active {
    transition-duration: 0.01ms;
  }
}
</style>
