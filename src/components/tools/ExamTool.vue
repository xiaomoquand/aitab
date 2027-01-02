<template>
  <div class="ex-tool">
    <!-- 概要：下一场考试 -->
    <div class="card ex-summary">
      <div class="exs-head">
        <Icon name="calendar-check" :size="16" color="var(--accent)" />
        <b>考试日程</b>
        <span class="exs-sub">填写场次与科目后，主页会自动显示最近一场考试倒计时</span>
      </div>
      <p v-if="nextSubject" class="exs-next">
        下一场：<b>{{ nextSubject.examName }} · {{ nextSubject.name }}</b>
        <span class="num">{{ fmtDate(nextSubject) }} {{ fmtTime(nextSubject) }}</span>
        <em :class="{ now: isOngoing }">{{ isOngoing ? '进行中' : daysLabel(nextSubject) }}</em>
      </p>
      <p v-else-if="totalSubjectCount" class="exs-next muted">所有考试已结束，可安排下一场</p>
      <p v-else class="exs-next muted">还没有安排，先添加一个考试场次</p>
    </div>

    <!-- 场次列表 -->
    <div v-for="exam in exams" :key="exam.id" class="card ex-exam-card">
      <div class="ex-exam-head">
        <input
          class="ex-name-input"
          :value="exam.name"
          placeholder="场次名称，如：期末考试"
          maxlength="30"
          @change="renameExam(exam.id, $event.target.value)"
        />
        <button class="icon-ghost-btn" :class="{ danger: exam.subjects.length === 0 }" title="删除场次" @click="removeExamWithToast(exam)">
          <Icon name="trash" :size="14" />
        </button>
      </div>

      <div class="ex-sub-list">
        <div v-for="s in sortedSubjects(exam)" :key="s.id" class="ex-sub-item" :class="{ past: subjectStatus(s) === 'done' }">
          <div class="ex-sub-row">
            <input
              class="ex-input ex-subject-input"
              :value="s.name"
              placeholder="科目"
              maxlength="20"
              @change="updateSubject(exam.id, s.id, { name: $event.target.value })"
            />
            <input
              class="ex-input ex-date-input"
              type="date"
              :value="s.date"
              @change="updateSubject(exam.id, s.id, { date: $event.target.value })"
            />
            <input
              class="ex-input ex-time-input"
              type="time"
              :value="s.start"
              title="开始时间"
              @change="updateSubject(exam.id, s.id, { start: $event.target.value })"
            />
            <input
              class="ex-input ex-time-input"
              type="time"
              :value="s.end"
              title="结束时间（选了科目与开始时间后会自动补写）"
              @change="updateSubject(exam.id, s.id, { end: $event.target.value })"
            />
            <button class="icon-ghost-btn" title="删除科目" @click="removeSubjectWithToast(exam, s)">
              <Icon name="x" :size="13" />
            </button>
          </div>
          <div class="ex-sub-quick">
            <button
              v-for="p in SUBJECT_DURATION_PRESETS"
              :key="p.name"
              type="button"
              class="ex-chip"
              :class="{ on: s.name.includes(p.name) }"
              :title="`${p.name}：考试时长 ${p.minutes} 分钟`"
              @click="applySubjectPreset(exam, s, p)"
            >
              {{ p.name }} {{ p.minutes }}′
            </button>
            <i class="ex-chip-sep" aria-hidden="true"></i>
            <button
              v-for="t in START_TIME_PRESETS"
              :key="t.value"
              type="button"
              class="ex-chip"
              :class="{ on: s.start === t.value }"
              :title="`开考时间设为 ${t.value}`"
              @click="applyStartPreset(exam, s, t)"
            >
              {{ t.label }}
            </button>
          </div>
        </div>
      </div>

      <button class="add-sub-btn" @click="addSubjectWithToast(exam)">
        <Icon name="plus" :size="13" :stroke="2.4" /> 添加科目
      </button>
    </div>

    <div v-if="!exams.length" class="ex-none">
      <span class="ex-none-ico"><Icon name="calendar-check" :size="28" /></span>
      <b>还没有考试场次</b>
      <i>例如「期末考试」「第一次月考」，一个场次下可以排多门科目</i>
    </div>

    <button class="btn btn-ghost add-exam-btn" @click="addExamWithToast">
      <Icon name="plus" :size="14" :stroke="2.4" /> 添加考试场次
    </button>
  </div>
</template>

<script setup>
import Icon from '../Icon.vue'
import { computed } from 'vue'
import { useToast } from '../../composables/useToast.js'
import {
  useExamSchedule,
  subjectStatus, subjectStart, daysLabel, fmtDate, fmtTime,
  SUBJECT_DURATION_PRESETS, START_TIME_PRESETS,
} from '../../composables/useExamSchedule.js'

const { toast } = useToast()
const {
  exams, nextSubject, totalSubjectCount,
  addExam, removeExam, renameExam,
  addSubject, removeSubject, updateSubject,
} = useExamSchedule()

const isOngoing = computed(() => nextSubject.value && subjectStatus(nextSubject.value) === 'ongoing')

function sortedSubjects(exam) {
  return [...exam.subjects].sort((a, b) => subjectStart(a) - subjectStart(b))
}

function addExamWithToast() {
  const e = addExam(`第 ${exams.value.length + 1} 场考试`)
  toast(`已添加「${e.name}」，点击名称可修改`, 'success')
}
function removeExamWithToast(exam) {
  removeExam(exam.id)
  toast(`已删除场次「${exam.name}」`, 'info')
}
function addSubjectWithToast(exam) {
  addSubject(exam.id, {})
}
function removeSubjectWithToast(exam, s) {
  removeSubject(exam.id, s.id)
  toast(`已删除科目「${s.name}」`, 'info')
}
/* 快捷预设：点科目时长 chip 会写入科目名并按预设自动补写结束时间；点时间 chip 写入开考时间同样自动补写 */
function applySubjectPreset(exam, s, p) {
  updateSubject(exam.id, s.id, { name: p.name })
}
function applyStartPreset(exam, s, t) {
  updateSubject(exam.id, s.id, { start: t.value })
}
</script>

<style scoped>
.ex-tool { display: flex; flex-direction: column; gap: var(--g3); padding-bottom: var(--g2); }

/* ---------- 概要 ---------- */
.ex-summary { padding: var(--g4); }
.exs-head { display: flex; align-items: center; gap: var(--g2); }
.exs-head b { font-size: var(--t-title3); font-weight: var(--fw-bold); }
.exs-sub { font-size: var(--t-footnote); color: var(--text-3); margin-left: var(--g1); }
.exs-next {
  margin: var(--g3) 0 0;
  font-size: var(--t-body);
  color: var(--text-2);
  display: flex;
  align-items: baseline;
  gap: var(--g2);
  flex-wrap: wrap;
}
.exs-next b { color: var(--text-1); font-weight: var(--fw-semibold); }
.exs-next .num { font-variant-numeric: tabular-nums; }
.exs-next em {
  font-style: normal;
  font-size: var(--t-footnote);
  font-weight: var(--fw-semibold);
  color: var(--accent-text);
  background: var(--accent-soft, var(--paper-3));
  padding: 2px var(--g2);
  border-radius: var(--r-pill);
}
.exs-next em.now { color: var(--on-accent); background: var(--accent); }
.exs-next.muted { color: var(--text-3); }

/* ---------- 场次卡 ---------- */
.ex-exam-card { padding: var(--g4); }
.ex-exam-head { display: flex; align-items: center; gap: var(--g2); margin-bottom: var(--g3); }
.ex-name-input {
  flex: 1;
  min-width: 0;
  height: var(--ctl-md, 36px);
  border: 1px solid transparent;
  border-radius: var(--r-lg);
  background: transparent;
  font-size: var(--t-title3);
  font-weight: var(--fw-bold);
  color: var(--text-1);
  padding: 0 var(--g2);
  transition: background var(--dur-2) var(--ease-out), border-color var(--dur-2) var(--ease-out);
}
.ex-name-input:hover { background: var(--paper-3); }
.ex-name-input:focus { outline: none; background: var(--paper); border-color: var(--accent); }

.icon-ghost-btn {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: var(--r-lg);
  border: 1px solid var(--rule);
  background: var(--paper);
  color: var(--text-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: color var(--dur-2) var(--ease-out), border-color var(--dur-2) var(--ease-out), background var(--dur-2) var(--ease-out);
}
.icon-ghost-btn:hover { color: var(--text-1); border-color: var(--line-strong); }
.icon-ghost-btn.danger:hover { color: var(--red-text, #c62828); border-color: currentColor; }

/* ---------- 科目行 ---------- */
.ex-sub-list { display: flex; flex-direction: column; gap: var(--g2); }
.ex-sub-item {
  padding: var(--g2);
  border: 1px solid var(--rule);
  border-radius: var(--r-xl);
  background: var(--paper-3);
}
.ex-sub-item.past { opacity: 0.55; }
.ex-sub-row {
  display: flex;
  align-items: center;
  gap: var(--g2);
}
.ex-input {
  height: var(--ctl-sm, 32px);
  border: 1px solid var(--rule);
  border-radius: var(--r-lg);
  background: var(--paper);
  color: var(--text-1);
  font-size: var(--t-callout);
  padding: 0 var(--g2);
  font-variant-numeric: tabular-nums;
  transition: border-color var(--dur-2) var(--ease-out), background var(--dur-2) var(--ease-out);
}
.ex-input:focus { outline: none; border-color: var(--accent); }
.ex-subject-input { flex: 1.4; min-width: 72px; }
.ex-date-input { flex: 1.3; min-width: 118px; }
.ex-time-input { flex: 1; min-width: 88px; }

/* 常用预设 chips：科目时长 + 便利开考时间 */
.ex-sub-quick {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--g1);
  margin-top: var(--g2);
}
.ex-chip {
  height: 24px;
  padding: 0 10px;
  border: 1px solid var(--rule);
  border-radius: var(--r-pill);
  background: var(--paper);
  color: var(--text-2);
  font-size: var(--t-caption);
  font-weight: var(--fw-medium);
  line-height: 1;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  transition: color var(--dur-2) var(--ease-out), border-color var(--dur-2) var(--ease-out), background var(--dur-2) var(--ease-out);
}
.ex-chip:hover { color: var(--accent-text); border-color: var(--accent); }
.ex-chip:active { transform: scale(var(--press-scale, 0.96)); }
.ex-chip.on { color: var(--on-accent); background: var(--accent); border-color: var(--accent); }
.ex-chip-sep { width: 1px; height: 14px; background: var(--rule); margin: 0 var(--gh); flex: none; }

/* ---------- 添加与空态 ---------- */
.add-sub-btn {
  margin-top: var(--g3);
  width: 100%;
  height: var(--ctl-sm, 32px);
  border: 1px dashed var(--line-strong);
  border-radius: var(--r-lg);
  background: transparent;
  color: var(--text-2);
  font-size: var(--t-footnote);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--g1);
  cursor: pointer;
  transition: border-color var(--dur-2) var(--ease-out), color var(--dur-2) var(--ease-out), background var(--dur-2) var(--ease-out);
}
.add-sub-btn:hover { border-color: var(--accent); color: var(--accent-text); background: var(--paper-3); }

.add-exam-btn { justify-content: center; }

.ex-none {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: var(--g5) var(--g4);
  border: 1px dashed var(--line-strong);
  border-radius: var(--r-2xl);
  text-align: center;
}
.ex-none-ico {
  width: 52px;
  height: 52px;
  border-radius: var(--r-3xl);
  background: var(--paper-3);
  color: var(--text-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--g1);
}
.ex-none b { font-size: var(--t-body); font-weight: var(--fw-semibold); color: var(--text-1); }
.ex-none i { font-style: normal; font-size: var(--t-footnote); color: var(--text-3); }
</style>
