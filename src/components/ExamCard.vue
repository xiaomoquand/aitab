<template>
  <div class="ex-card" :data-cols="cols" :data-rows="rows">
    <header class="ex-top">
      <span class="ex-title">
        <span class="ex-ico"><Icon name="calendar-check" :size="14" /></span>
        <b>考试日程</b>
      </span>
      <span v-if="nextSubject" class="ex-chip" :class="{ now: isOngoing }">{{ isOngoing ? '进行中' : daysLabel(nextSubject) }}</span>
      <span v-else-if="totalSubjectCount" class="ex-chip">已结束</span>
    </header>

    <div class="ex-body">
      <!-- 未填写：空状态 -->
      <div v-if="!nextSubject && !totalSubjectCount" class="ex-empty">
        <span class="ex-empty-ico"><Icon name="calendar-check" :size="26" /></span>
        <b>还没有考试安排</b>
        <i>点击填写考试场次与科目</i>
      </div>

      <!-- 全部结束 -->
      <div v-else-if="!nextSubject" class="ex-empty">
        <span class="ex-empty-ico done"><Icon name="check-circle" :size="26" /></span>
        <b>考试已全部结束</b>
        <i>点击可安排下一场考试</i>
      </div>

      <!-- 最近一场 -->
      <div v-else class="ex-next">
        <div class="ex-count">
          <b v-if="isOngoing" class="ex-count-word">进行中</b>
          <template v-else-if="daysUntil(nextSubject) <= 1">
            <b class="ex-count-word">{{ daysLabel(nextSubject) }}</b>
          </template>
          <template v-else>
            <b class="ex-count-num num">{{ daysUntil(nextSubject) }}</b>
            <i class="ex-count-unit">天</i>
          </template>
        </div>
        <div class="ex-info">
          <strong class="ex-subject">{{ nextSubject.name }}</strong>
          <span v-if="showExamName" class="ex-exam">{{ nextSubject.examName }}</span>
          <span class="ex-time num">{{ fmtDate(nextSubject) }} {{ fmtTime(nextSubject) }}</span>
        </div>
      </div>

      <!-- 大尺寸：再列后续科目 -->
      <div v-if="showMore && moreSubjects.length" class="ex-more">
        <span v-for="s in moreSubjects" :key="s.id" class="ex-more-row">
          <i class="ex-more-dot" aria-hidden="true"></i>
          <b>{{ s.name }}</b>
          <span class="num">{{ fmtDate(s) }} {{ s.start }}</span>
        </span>
      </div>
    </div>

    <footer class="ex-foot">
      <span class="ex-date num">{{ todayShort }}</span>
      <span class="ex-note">{{ totalSubjectCount ? `共 ${totalSubjectCount} 科` : '未安排' }}</span>
      <span class="ex-go" aria-hidden="true"><Icon name="chevron-right" :size="11" /></span>
    </footer>
  </div>
</template>

<script setup>
import Icon from './Icon.vue'
import { computed } from 'vue'
import {
  useExamSchedule, daysUntil, daysLabel, fmtDate, fmtTime, subjectStatus,
} from '../composables/useExamSchedule.js'

/* 考试日程卡片：主页小组件与工具页预览共用。
   尺寸由 cols（2 / 3 / 4 / 6 列，6 = 整行）与 rows（1 / 2 / 3 行）驱动，样式按属性切换变量。 */
const props = defineProps({
  cols: { type: Number, default: 3 },
  rows: { type: Number, default: 2 },
})

const {
  upcomingSubjects, nextSubject, totalSubjectCount, nowMs,
} = useExamSchedule()

const isOngoing = computed(() => nextSubject.value && subjectStatus(nextSubject.value) === 'ongoing')
const showExamName = computed(() => props.cols >= 3)
const showMore = computed(() => props.cols >= 4 && props.rows >= 2)
const moreSubjects = computed(() => upcomingSubjects.value.slice(1, 3))

const todayShort = computed(() => {
  const d = new Date(nowMs.value)
  return `${d.getMonth() + 1}月${d.getDate()}日`
})
</script>

<style scoped>
/* ============================================================
   考试日程卡片 — Swiss × iOS 扁平：纸面底 + 发丝线 + 等宽粗数字
   纯色、无渐变 / 无阴影 / 无模糊 / 无装饰。
   ============================================================ */
.ex-card {
  --ex-pad: 14px 16px 12px;
  --ex-title: 15px;
  --ex-num: 34px;
  --ex-word: 22px;
  --ex-subject: 20px;
  --ex-exam: 11px;
  --ex-time: 11px;
  --ex-ico: 24px;
  --ex-gap: 8px;

  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: var(--ex-pad);
  gap: var(--ex-gap);
  border-radius: var(--r-3xl);
  background: var(--paper-2);
  border: 1px solid var(--rule);
  color: var(--ink);
  font-family: var(--font-sans);
  overflow: hidden;
  transition: background var(--dur-3) var(--ease-out);
}

/* ---------- 顶栏 ---------- */
.ex-top {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
  min-width: 0;
}
.ex-title {
  display: inline-flex;
  align-items: center;
  gap: var(--g2);
  min-width: 0;
}
.ex-ico {
  width: var(--ex-ico);
  height: var(--ex-ico);
  border-radius: var(--r-md);
  background: var(--accent);
  color: var(--on-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.ex-title b {
  font-size: var(--ex-title);
  font-weight: var(--fw-semibold);
  line-height: 1.2;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ex-chip {
  flex: none;
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-2);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.ex-chip.now {
  color: var(--accent-text);
  font-weight: 600;
}

/* ---------- 主体 ---------- */
.ex-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--ex-gap);
}
.ex-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  text-align: center;
}
.ex-empty-ico {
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
.ex-empty-ico.done { color: var(--ink-3); }
.ex-empty b {
  font-size: 13px;
  font-weight: var(--fw-semibold);
  color: var(--ink);
}
.ex-empty i {
  font-style: normal;
  font-size: 11px;
  color: var(--ink-3);
}

.ex-next {
  display: flex;
  align-items: center;
  gap: var(--g3);
  min-width: 0;
}
.ex-count {
  flex: none;
  display: flex;
  align-items: baseline;
  gap: 3px;
  min-width: 0;
}
.ex-count-num {
  font-size: var(--ex-num);
  font-weight: 800;
  line-height: 0.95;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.ex-count-word {
  font-size: var(--ex-word);
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.01em;
  color: var(--ink);
  white-space: nowrap;
}
.ex-count-word::before {
  content: '';
  display: none;
}
.ex-count-unit {
  font-style: normal;
  font-size: 12px;
  color: var(--ink-2);
}
.ex-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.ex-subject {
  font-size: var(--ex-subject);
  font-weight: var(--fw-bold);
  line-height: 1.15;
  letter-spacing: 0.01em;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ex-exam {
  font-size: var(--ex-exam);
  color: var(--ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ex-time {
  font-size: var(--ex-time);
  color: var(--ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

/* 后续科目（大尺寸形态） */
.ex-more {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: var(--g2);
  border-top: 1px solid var(--rule);
}
.ex-more-row {
  display: flex;
  align-items: center;
  gap: var(--g2);
  font-size: 11px;
  color: var(--ink-2);
  min-width: 0;
}
.ex-more-row b {
  font-weight: var(--fw-semibold);
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ex-more-row .num {
  margin-left: auto;
  color: var(--ink-3);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.ex-more-dot {
  width: 5px;
  height: 5px;
  border-radius: var(--r-pill);
  background: var(--accent);
  flex: none;
}

/* ---------- 底栏 ---------- */
.ex-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--g2);
  min-width: 0;
}
.ex-date {
  margin-right: auto;
  font-size: 11px;
  color: var(--ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.ex-note {
  flex: none;
  font-size: 10px;
  color: var(--ink-3);
  white-space: nowrap;
}
.ex-go {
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
  .ex-card:hover .ex-go {
    transform: translateX(2px);
  }
}

/* ============================================================
   尺寸适配：2 / 3 / 4 / 6 列 × 1 / 2 / 3 行
   ============================================================ */

/* ---- 4 列：数字更大 ---- */
.ex-card[data-cols='4'] {
  --ex-num: 32px;
  --ex-subject: 19px;
}

/* ---- 6 列（整行） ---- */
.ex-card[data-cols='6'] {
  --ex-num: 38px;
  --ex-word: 24px;
  --ex-subject: 22px;
  --ex-pad: 16px 20px 14px;
  --ex-title: 16px;
  --ex-exam: 12px;
  --ex-time: 12px;
  --ex-gap: 10px;
}

/* ---- 2 列（紧凑）：隐藏场次名 ---- */
.ex-card[data-cols='2'] {
  --ex-num: 26px;
  --ex-word: 17px;
  --ex-subject: 15px;
  --ex-pad: 12px 12px 10px;
  --ex-title: 13px;
  --ex-ico: 22px;
  --ex-gap: 6px;
}
.ex-card[data-cols='2'] .ex-exam { display: none; }
.ex-card[data-cols='2'] .ex-next { gap: var(--g2); }

/* ---- 3 行高 ---- */
.ex-card[data-rows='3'] {
  --ex-num: 46px;
  --ex-word: 26px;
  --ex-subject: 24px;
  --ex-gap: 12px;
}
.ex-card[data-rows='3'][data-cols='2'] {
  --ex-num: 34px;
  --ex-subject: 17px;
}
.ex-card[data-rows='3'][data-cols='4'] {
  --ex-num: 42px;
}
.ex-card[data-rows='3'][data-cols='6'] {
  --ex-num: 48px;
}

/* ---- 1 行高（紧凑横排）：隐藏底栏 ---- */
.ex-card[data-rows='1'] {
  --ex-num: 28px;
  --ex-word: 18px;
  --ex-subject: 16px;
  --ex-pad: 10px 14px;
  --ex-gap: 6px;
}
.ex-card[data-rows='1'] .ex-foot { display: none; }
.ex-card[data-rows='1'] .ex-empty b { font-size: 12px; }
.ex-card[data-rows='1'] .ex-empty-ico { width: 34px; height: 34px; }
.ex-card[data-rows='1'][data-cols='2'] {
  --ex-num: 22px;
  --ex-word: 15px;
  --ex-subject: 14px;
  --ex-pad: 10px 10px;
  --ex-title: 12px;
  --ex-ico: 20px;
  --ex-gap: 4px;
}
.ex-card[data-rows='1'][data-cols='4'] {
  --ex-num: 32px;
}
.ex-card[data-rows='1'][data-cols='6'] {
  --ex-num: 34px;
  --ex-pad: 12px 20px;
}

/* ---------- 减少动态效果 ---------- */
@media (prefers-reduced-motion: reduce) {
  .ex-card,
  .ex-go {
    transition: none;
  }
  .ex-card:hover .ex-go {
    transform: none;
  }
}
</style>
