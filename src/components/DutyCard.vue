<template>
  <div class="du-card" :data-cols="cols" :data-rows="rows">
    <header class="du-top">
      <span class="du-title">
        <span class="du-ico"><Icon name="duty" :size="14" /></span>
        <b>今日值日</b>
      </span>
      <span class="du-group num">第 {{ groupNo }} / {{ groupCount }} 组</span>
    </header>

    <div class="du-body">
      <div class="du-part du-part--board">
        <span class="du-label"><Icon name="eraser" :size="10" /> 擦黑板</span>
        <div class="du-nums">
          <span v-for="m in boardMembers" :key="m.id" class="du-person">
            <b class="du-no num">{{ m.no }}</b>
            <i v-if="m.name" class="du-name">{{ m.name }}</i>
          </span>
        </div>
      </div>
      <span class="du-div" aria-hidden="true"></span>
      <div v-if="areaMembers.length" class="du-part du-part--area">
        <span class="du-label"><Icon name="users" :size="10" /> 公区</span>
        <div class="du-nums">
          <span v-for="m in areaMembers" :key="m.id" class="du-person">
            <b class="du-no num">{{ m.no }}</b>
            <i v-if="m.name" class="du-name">{{ m.name }}</i>
          </span>
        </div>
      </div>
    </div>

    <footer class="du-foot">
      <span class="du-date num">{{ shortDate }}</span>
      <span v-if="isLastGroup" class="du-note">末组 {{ members.length }} 人</span>
      <span class="du-go" aria-hidden="true"><Icon name="chevron-right" :size="11" /></span>
    </footer>
  </div>
</template>

<script setup>
import Icon from './Icon.vue'
import { useClassDuty } from '../composables/useClassDuty.js'

/* 今日值日卡片：主页小组件与工具页预览共用。
   尺寸由 cols（2 / 3 / 4 / 6 列，6 = 整行）与 rows（1 / 2 / 3 行）驱动，样式按属性切换变量。 */
defineProps({
  cols: { type: Number, default: 3 },
  rows: { type: Number, default: 2 },
})

const { groupNo, groupCount, members, boardMembers, areaMembers, isLastGroup, shortDate } = useClassDuty()
</script>

<style scoped>
/* ============================================================
   今日值日卡片 — Swiss × iOS 扁平：纸面底 + 发丝线 + 等宽粗数字
   纯色、无渐变 / 无阴影 / 无模糊 / 无装饰。
   ============================================================ */
.du-card {
  --du-pad: 14px 16px 12px;
  --du-title: 15px;
  --du-no: 34px;
  --du-name: 11px;
  --du-label: 10px;
  --du-group: 11px;
  --du-ico: 24px;
  --du-gap: 8px;
  --du-part-gap: 10px;

  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: var(--du-pad);
  gap: var(--du-gap);
  border-radius: var(--r-3xl);
  background: var(--paper-2);
  border: 1px solid var(--rule);
  color: var(--ink);
  font-family: var(--font-sans);
  overflow: hidden;
  transition: background var(--dur-3) var(--ease-out);
}

/* ---------- 顶栏 ---------- */
.du-top {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
  min-width: 0;
}
.du-title {
  display: inline-flex;
  align-items: center;
  gap: var(--g2);
  min-width: 0;
}
.du-ico {
  width: var(--du-ico);
  height: var(--du-ico);
  border-radius: var(--r-md);
  background: var(--accent);
  color: var(--on-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.du-title b {
  font-size: var(--du-title);
  font-weight: var(--fw-semibold);
  line-height: 1.2;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.du-group {
  flex: none;
  font-size: var(--du-group);
  font-weight: 500;
  color: var(--ink-2);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* ---------- 主体：擦黑板 / 公区 ---------- */
.du-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--du-part-gap);
}
.du-part {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.du-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--du-label);
  line-height: 1.3;
  letter-spacing: 0.06em;
  font-weight: 500;
  color: var(--ink-2);
  text-transform: uppercase;
  white-space: nowrap;
}
.du-nums {
  display: flex;
  align-items: flex-end;
  gap: var(--g3);
  min-width: 0;
}
.du-person {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
}
.du-no {
  font-size: var(--du-no);
  font-weight: 800;
  line-height: 0.95;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.du-name {
  font-style: normal;
  font-size: var(--du-name);
  line-height: 1.3;
  color: var(--ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.du-div {
  display: block;
  height: 1px;
  background: var(--rule);
  flex: none;
}

/* ---------- 底栏 ---------- */
.du-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--g2);
  min-width: 0;
}
.du-date {
  margin-right: auto;
  font-size: 11px;
  color: var(--ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.du-note {
  flex: none;
  font-size: 10px;
  color: var(--ink-3);
  white-space: nowrap;
}
.du-go {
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
  .du-card:hover .du-go {
    transform: translateX(2px);
  }
}

/* ============================================================
   尺寸适配：2 / 3 / 4 / 6 列 × 1 / 2 / 3 行
   ============================================================ */

/* ---- 4 列（353）：两栏并排 + 竖发丝线 ---- */
.du-card[data-cols='4'] {
  --du-no: 32px;
}
.du-card[data-cols='4'] .du-body {
  flex-direction: row;
  align-items: center;
  gap: var(--g3);
}
.du-card[data-cols='4'] .du-div {
  width: 1px;
  height: auto;
  align-self: stretch;
}

/* ---- 6 列（536）：整行，两栏并排，号码更大 ---- */
.du-card[data-cols='6'] {
  --du-no: 38px;
  --du-pad: 16px 20px 14px;
  --du-title: 16px;
  --du-name: 12px;
  --du-part-gap: 12px;
}
.du-card[data-cols='6'] .du-body {
  flex-direction: row;
  align-items: center;
  gap: var(--g5);
}
.du-card[data-cols='6'] .du-div {
  width: 1px;
  height: auto;
  align-self: stretch;
}

/* ---- 2 列（171）：紧凑，隐藏姓名，号码缩小 ---- */
.du-card[data-cols='2'] {
  --du-no: 26px;
  --du-pad: 12px 12px 10px;
  --du-title: 13px;
  --du-ico: 22px;
  --du-group: 10px;
  --du-gap: 6px;
  --du-part-gap: 8px;
  --du-label: 9px;
}
.du-card[data-cols='2'] .du-name {
  display: none;
}
.du-card[data-cols='2'] .du-nums {
  gap: var(--g2);
}

/* ---- 行高 3 行（366）：号码放大 ---- */
.du-card[data-rows='3'] {
  --du-no: 46px;
  --du-name: 12px;
  --du-part-gap: 14px;
  --du-gap: 12px;
}
.du-card[data-rows='3'][data-cols='2'] {
  --du-no: 34px;
}
.du-card[data-rows='3'][data-cols='4'] {
  --du-no: 42px;
}
.du-card[data-rows='3'][data-cols='6'] {
  --du-no: 48px;
}

/* ---- 1 行高（114）：隐藏底栏，紧凑横排 ---- */
.du-card[data-rows='1'] {
  --du-no: 28px;
  --du-pad: 10px 14px;
  --du-gap: 6px;
  --du-part-gap: 8px;
}
.du-card[data-rows='1'] .du-foot {
  display: none;
}
.du-card[data-rows='1'] .du-body {
  flex-direction: row;
  align-items: center;
  gap: var(--g3);
}
.du-card[data-rows='1'] .du-div {
  width: 1px;
  height: auto;
  align-self: stretch;
}
.du-card[data-rows='1'][data-cols='2'] {
  --du-no: 22px;
  --du-title: 12px;
  --du-ico: 20px;
  --du-pad: 10px 10px;
  --du-gap: 4px;
  --du-part-gap: 4px;
}
.du-card[data-rows='1'][data-cols='4'] {
  --du-no: 32px;
}
.du-card[data-rows='1'][data-cols='6'] {
  --du-no: 34px;
  --du-pad: 12px 20px;
}

/* ---------- 减少动态效果 ---------- */
@media (prefers-reduced-motion: reduce) {
  .du-card,
  .du-go {
    transition: none;
  }
  .du-card:hover .du-go {
    transform: none;
  }
}
</style>
