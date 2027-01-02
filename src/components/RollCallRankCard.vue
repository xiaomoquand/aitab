<template>
  <div class="rr-card" :data-cols="cols" :data-rows="rows">
    <header class="rr-top">
      <span class="rr-title">
        <span class="rr-ico"><Icon name="trophy-fill" :size="14" /></span>
        <b>抽号排行榜</b>
      </span>
      <span class="rr-chip num">累计 {{ totalDraws }} 次</span>
    </header>

    <div class="rr-body">
      <div v-if="!rowsShown.length" class="rr-empty">
        <span class="rr-empty-ico"><Icon name="dice" :size="24" /></span>
        <b>还没有抽号记录</b>
        <i>用桌宠点名或点名工具抽一次</i>
      </div>
      <ol v-else class="rr-list">
        <li v-for="(row, i) in rowsShown" :key="row.num" class="rr-row">
          <span class="rr-rank num" :class="{ top: i < 3 }">{{ i + 1 }}</span>
          <span class="rr-who">
            <b class="rr-label">{{ numberOnly ? row.num + ' 号' : (row.name || row.num + ' 号') }}</b>
            <span class="rr-bar" aria-hidden="true"><i :style="{ width: barWidth(row.count) }" /></span>
          </span>
          <span class="rr-count"><b class="num">{{ row.count }}</b> 次</span>
        </li>
      </ol>
    </div>

    <footer class="rr-foot">
      <span class="rr-foot-note">{{ numberOnly ? '按学号统计' : '按名单统计' }} · 次数降序</span>
      <span class="rr-go" aria-hidden="true"><Icon name="chevron-right" :size="11" /></span>
    </footer>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Icon from './Icon.vue'
import { useRollCall } from '../composables/useRollCall.js'

/* 抽号排行榜卡片：主页小组件与点名统计同源（useRollCall.statsRows），按被抽中次数降序。
   尺寸由 cols（2 / 3 / 4 / 6 列）与 rows（1 / 2 / 3 行）驱动。 */
const props = defineProps({
  cols: { type: Number, default: 3 },
  rows: { type: Number, default: 2 },
})

const { statsRows, totalDraws, numberOnly } = useRollCall()

const ranked = computed(() =>
  statsRows.value
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count || a.num - b.num),
)
const maxCount = computed(() => (ranked.value.length ? ranked.value[0].count : 1))
const limit = computed(() => {
  if (props.rows <= 1) return props.cols >= 6 ? 6 : props.cols >= 4 ? 4 : 3
  if (props.rows === 2) return props.cols >= 6 ? 8 : props.cols >= 4 ? 6 : 4
  return props.cols >= 6 ? 12 : props.cols >= 4 ? 9 : 6
})
const rowsShown = computed(() => ranked.value.slice(0, limit.value))

function barWidth(count) {
  const pct = Math.max(8, Math.round((count / Math.max(1, maxCount.value)) * 100))
  return pct + '%'
}
</script>

<style scoped>
/* ============================================================
   抽号排行榜卡片 — Swiss × iOS 扁平：纸面底 + 发丝线 + 等宽粗数字
   纯色、无渐变 / 无阴影 / 无模糊 / 无装饰。
   ============================================================ */
.rr-card {
  --rr-pad: 14px 16px 12px;
  --rr-title: 15px;
  --rr-ico: 24px;
  --rr-row: 24px;
  --rr-gap: 8px;

  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: var(--rr-pad);
  gap: var(--rr-gap);
  border-radius: var(--r-3xl);
  background: var(--paper-2);
  border: 1px solid var(--rule);
  color: var(--ink);
  font-family: var(--font-sans);
  overflow: hidden;
  transition: background var(--dur-3) var(--ease-out);
}

/* ---------- 顶栏 ---------- */
.rr-top {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
  min-width: 0;
}
.rr-title {
  display: inline-flex;
  align-items: center;
  gap: var(--g2);
  min-width: 0;
}
.rr-ico {
  width: var(--rr-ico);
  height: var(--rr-ico);
  border-radius: var(--r-md);
  background: var(--accent);
  color: var(--on-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.rr-title b {
  font-size: var(--rr-title);
  font-weight: var(--fw-semibold);
  line-height: 1.2;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rr-chip {
  flex: none;
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-2);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* ---------- 主体 ---------- */
.rr-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.rr-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  text-align: center;
}
.rr-empty-ico {
  width: 44px;
  height: 44px;
  border-radius: var(--r-2xl);
  background: var(--paper);
  border: 1px solid var(--rule);
  color: var(--ink-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 2px;
}
.rr-empty b {
  font-size: 13px;
  font-weight: var(--fw-semibold);
  color: var(--ink);
}
.rr-empty i {
  font-style: normal;
  font-size: 11px;
  color: var(--ink-3);
}

.rr-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
}
.rr-row {
  display: flex;
  align-items: center;
  gap: var(--g2);
  min-height: var(--rr-row);
  padding: 3px 0;
  border-top: 1px solid var(--rule);
  min-width: 0;
}
.rr-row:first-child {
  border-top: 0;
}
.rr-rank {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: var(--r-pill);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-2);
  background: var(--paper);
  border: 1px solid var(--rule);
  font-variant-numeric: tabular-nums;
}
.rr-rank.top {
  color: var(--on-accent);
  background: var(--accent);
  border-color: var(--accent);
}
.rr-who {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.rr-label {
  font-size: 12px;
  line-height: 1.15;
  font-weight: var(--fw-semibold);
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.rr-bar {
  display: block;
  height: 3px;
  border-radius: var(--r-pill);
  background: var(--fill-1);
  overflow: hidden;
}
.rr-bar i {
  display: block;
  height: 100%;
  border-radius: var(--r-pill);
  background: var(--accent);
  transition: width var(--dur-3) var(--ease-out);
}
.rr-count {
  flex: none;
  font-size: 11px;
  color: var(--ink-2);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.rr-count b {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
}

/* ---------- 底栏 ---------- */
.rr-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--g2);
  min-width: 0;
}
.rr-foot-note {
  margin-right: auto;
  font-size: 10px;
  color: var(--ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rr-go {
  flex: none;
  width: 20px;
  height: 20px;
  border-radius: var(--r-pill);
  border: 1px solid var(--rule);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-2);
  transition: transform var(--dur-2) var(--ease-out);
}
@media (hover: hover) {
  .rr-card:hover .rr-go {
    transform: translateX(2px);
  }
}

/* ============================================================
   尺寸适配：2 / 3 / 4 / 6 列 × 1 / 2 / 3 行
   ============================================================ */
.rr-card[data-cols='4'] {
  --rr-title: 16px;
  --rr-row: 26px;
}
.rr-card[data-cols='6'] {
  --rr-pad: 16px 20px 14px;
  --rr-title: 16px;
  --rr-row: 26px;
  --rr-gap: 10px;
}
.rr-card[data-cols='2'] {
  --rr-pad: 12px 12px 10px;
  --rr-title: 13px;
  --rr-ico: 22px;
  --rr-gap: 6px;
}
.rr-card[data-rows='1'] {
  --rr-pad: 10px 14px;
  --rr-gap: 6px;
}
.rr-card[data-rows='1'] .rr-foot {
  display: none;
}
.rr-card[data-rows='1'] .rr-empty-ico {
  display: none;
}
.rr-card[data-rows='1'] .rr-empty {
  flex-direction: row;
  gap: 8px;
}
.rr-card[data-rows='3'] {
  --rr-row: 28px;
  --rr-gap: 10px;
}

@media (prefers-reduced-motion: reduce) {
  .rr-card,
  .rr-bar i,
  .rr-go {
    transition: none;
  }
  .rr-card:hover .rr-go {
    transform: none;
  }
}
</style>
