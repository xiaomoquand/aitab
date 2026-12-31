<template>
  <div class="tool-run">
    <!-- 计时卡片 -->
    <div v-if="cardType === 'timer'" class="tool-card timer-card">
      <div class="tc-head">
        <span class="tc-icon"><Icon name="timer" :size="16" color="#fff" /></span>
        <span class="tc-title">{{ isCountdown ? '课堂倒计时' : '课堂正计时' }}</span>
        <span class="tc-state" :class="{ running: timerRunning, done: timerDone }">{{ stateLabel }}</span>
      </div>
      <div class="tc-body">
        <div class="tc-clock" :class="{ urgent: isCountdown && remainingSec <= 30 && timerRunning }">{{ timeText }}</div>
        <div class="tc-meta">
          <span v-if="targetText">{{ targetText }}</span>
          <span>{{ timerRunning ? '计时在后台持续运行' : (timerDone ? '计时已结束' : '计时已暂停') }}</span>
        </div>
        <UiButton class="tc-open-btn" size="sm" variant="secondary" @click="openTimer">
          <template #icon><Icon name="timer" :size="14" /></template>
          打开计时器
        </UiButton>
      </div>
    </div>

    <!-- 计时控制卡片 -->
    <div v-else-if="cardType === 'timer-control'" class="tool-card tc-control-card">
      <Icon :name="card.action === 'pause' ? 'pause' : 'refresh'" :size="17" color="var(--accent)" />
      <span class="tc-ctrl-text">{{ card.action === 'pause' ? '计时器已暂停' : '计时器已重置' }}</span>
      <UiButton size="sm" variant="secondary" @click="openTimer">打开计时器</UiButton>
    </div>

    <!-- 随机点名卡片 -->
    <div v-else-if="cardType === 'roll-call'" class="tool-card roll-card">
      <div class="tc-head">
        <span class="tc-icon roll-icon"><Icon name="dice" :size="16" color="#fff" /></span>
        <span class="tc-title">随机点名结果</span>
        <span v-if="card.refilled" class="refill-tag">新一轮已开启</span>
      </div>
      <div class="stu-list">
        <div v-for="(s, i) in (card.students || [])" :key="i" class="stu-chip">
          <span class="stu-num">{{ s.num }}</span>
          <span v-if="s.name" class="stu-name">{{ s.name }}</span>
        </div>
      </div>
      <div class="tc-footer">
        <span class="tc-tip">已写入课堂点名记录</span>
        <UiButton class="tc-action-btn" size="sm" variant="secondary" @click="rollAgain">
          <template #icon><Icon name="dice" :size="13" /></template>
          大屏再抽一次
        </UiButton>
      </div>
    </div>

    <!-- 天气卡片 -->
    <div v-else-if="cardType === 'weather'" class="tool-card weather-card">
      <div class="w-icon"><Icon :name="card.icon || 'cloud-sun'" :size="30" color="var(--accent)" /></div>
      <div class="w-main">
        <div class="w-top"><b>{{ card.city }}</b><span>{{ card.text }}</span></div>
        <div class="w-temp-row">
          <strong>{{ card.temp }}°</strong>
          <span class="w-hl">最高 {{ card.high }}° · 最低 {{ card.low }}°</span>
        </div>
      </div>
    </div>

    <!-- 课程表卡片 -->
    <div v-else-if="cardType === 'schedule'" class="tool-card schedule-card">
      <div class="tc-head">
        <span class="tc-icon sched-icon"><Icon name="calendar" :size="15" color="#fff" /></span>
        <span class="tc-title">{{ card.label }}课程安排</span>
        <span class="sched-count">共 {{ (card.courses || []).length }} 节</span>
      </div>
      <div v-if="card.courses && card.courses.length" class="course-chips">
        <span
          v-for="(c, i) in card.courses"
          :key="i"
          class="course-chip"
          :class="{ current: i === card.currentIndex }"
        >
          {{ i + 1 }}. {{ c }}
        </span>
      </div>
      <p v-else class="empty-courses">暂无课程安排，好好休息～</p>
    </div>

    <!-- 打开工具卡片 -->
    <div v-else-if="cardType === 'open-tool'" class="tool-card tc-control-card">
      <Icon name="check-circle" :size="17" color="#30d158" />
      <span class="tc-ctrl-text">已打开「{{ card.name }}」</span>
      <UiButton v-if="card.toolId" size="sm" variant="secondary" @click="openTool(card.toolId)">再次打开</UiButton>
    </div>

    <!-- 无卡片 / 未知卡片：执行摘要 -->
    <div v-else class="tr-summary" :class="{ failed: run.ok === false }">
      <Icon :name="run.ok === false ? 'warning' : 'check-circle'" :size="15" :color="run.ok === false ? '#ff9f0a' : '#30d158'" />
      <span>{{ run.text || '操作已执行' }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Icon from '../Icon.vue'
import UiButton from '../ui/UiButton.vue'
import { useTimer } from '../../composables/useTimer.js'
import { requestTool } from '../../composables/useToolIntent.js'
import { navigateTo } from '../../services/toolBus.js'

const props = defineProps({
  run: { type: Object, required: true },
})

const { mode: timerMode, running: timerRunning, remainingSec, countdownTotal, elapsedSec, formatSeconds } = useTimer()

const card = computed(() => props.run?.card || {})
const cardType = computed(() => card.value.type || '')

const isCountdown = computed(() => (card.value.mode || timerMode.value) === 'countdown')
const timeText = computed(() => formatSeconds(isCountdown.value ? remainingSec.value : elapsedSec.value))
const timerDone = computed(() => isCountdown.value && timerMode.value === 'countdown' && remainingSec.value === 0)
const stateLabel = computed(() => timerDone.value ? '已结束' : (timerRunning.value ? '运行中' : '已暂停'))
const targetText = computed(() => {
  if (!isCountdown.value) return '正计时 · 累计用时'
  const target = timerMode.value === 'countdown' && countdownTotal.value ? countdownTotal.value : card.value.seconds
  return target ? `目标时长 ${formatSeconds(target)}` : '倒计时'
})

function openTimer() {
  requestTool('timer')
  navigateTo('tools')
}

function rollAgain() {
  requestTool('roll-call', { autoRoll: true })
  navigateTo('tools')
}

function openTool(id) {
  requestTool(id)
  navigateTo('tools')
}
</script>

<style scoped>
.tool-run {
  width: 100%;
  min-width: 0;
}
.tool-card {
  background: linear-gradient(155deg, var(--widget-top), var(--widget-bottom));
  backdrop-filter: blur(20px) saturate(1.5);
  -webkit-backdrop-filter: blur(20px) saturate(1.5);
  border: 1px solid var(--glass-border);
  border-radius: var(--r-2xl);
  padding: var(--g3);
  box-shadow: var(--glass-shadow);
  margin-bottom: var(--g2);
  max-width: 100%;
  box-sizing: border-box;
}
.tc-head {
  display: flex;
  align-items: center;
  gap: var(--g2);
}
.tc-icon {
  width: 28px;
  height: 28px;
  border-radius: var(--r-md);
  background: linear-gradient(135deg, var(--accent), var(--accent-deep));
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.roll-icon { background: linear-gradient(135deg, #bf5af2, #8e4de8); }
.sched-icon { background: linear-gradient(135deg, var(--teal), #2fb8a8); }
.tc-title {
  font-size: var(--t-body);
  line-height: var(--lh-body);
  font-weight: var(--fw-semibold);
  color: var(--text-1);
  flex: 1;
  min-width: 0;
}
.tc-state {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  padding: 0 var(--g2);
  border-radius: var(--r-pill);
  background: var(--fill-1);
  color: var(--text-2);
}
.tc-state.running { background: rgba(48, 209, 88, 0.14); color: #1da447; }
.tc-state.done { background: rgba(255, 59, 48, 0.13); color: var(--red); }
.tc-body {
  margin-top: var(--g2);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--g1);
}
.tc-clock {
  font-size: var(--t-display);
  line-height: var(--lh-display);
  font-weight: var(--fw-bold);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  color: var(--text-1);
}
.tc-clock.urgent { color: var(--red); }
.tc-meta {
  display: flex;
  gap: var(--g2);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
  flex-wrap: wrap;
}
.tc-open-btn {
  margin-top: var(--g2);
}
.tc-control-card {
  display: flex;
  align-items: center;
  gap: var(--g2);
}
.tc-ctrl-text {
  flex: 1;
  min-width: 0;
  font-size: var(--t-body);
  line-height: var(--lh-body);
  font-weight: var(--fw-semibold);
  color: var(--text-1);
}
.refill-tag {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--purple);
  background: rgba(191, 90, 242, 0.14);
  padding: 0 var(--g2);
  border-radius: var(--r-pill);
  font-weight: var(--fw-semibold);
}
.stu-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--g2);
  margin-top: var(--g2);
}
.stu-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--g2);
  padding: var(--gh) var(--g3) var(--gh) var(--g1);
  border-radius: var(--r-pill);
  background: var(--accent-soft);
  border: 1px solid rgba(10, 132, 255, 0.16);
}
.stu-num {
  min-width: 20px;
  height: 20px;
  padding: 0 var(--g1);
  border-radius: var(--r-pill);
  background: linear-gradient(135deg, var(--accent), var(--accent-deep));
  color: #fff;
  font-size: var(--t-footnote);
  line-height: 1;
  font-weight: var(--fw-bold);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.stu-name {
  font-size: var(--t-callout);
  line-height: var(--lh-callout);
  font-weight: var(--fw-semibold);
  color: var(--text-1);
}
.tc-footer {
  margin-top: var(--g3);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
  flex-wrap: wrap;
}
.tc-footer .tc-action-btn { margin-top: 0; }
.tc-tip { font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3); }
.weather-card {
  display: flex;
  align-items: center;
  gap: var(--g3);
  background: linear-gradient(135deg, rgba(10, 132, 255, 0.12), rgba(50, 200, 230, 0.1)), var(--widget-top);
}
.w-icon { flex: none; display: flex; align-items: center; justify-content: center; }
.w-main { flex: 1; min-width: 0; }
.w-top { display: flex; align-items: center; gap: var(--g2); }
.w-top b { font-size: var(--t-body); color: var(--text-1); }
.w-top span { font-size: var(--t-callout); color: var(--text-2); }
.w-temp-row { display: flex; align-items: baseline; gap: var(--g3); margin-top: var(--gh); flex-wrap: wrap; }
.w-temp-row strong { font-size: var(--t-large); font-weight: var(--fw-bold); color: var(--accent); line-height: 1; }
.w-hl { font-size: var(--t-footnote); color: var(--text-3); }
.sched-count { font-size: var(--t-footnote); color: var(--text-3); }
.course-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--g2);
  margin-top: var(--g2);
}
.course-chip {
  font-size: var(--t-callout);
  line-height: var(--lh-callout);
  font-weight: var(--fw-semibold);
  padding: var(--gh) var(--g2);
  border-radius: var(--r-md);
  background: var(--fill-1);
  color: var(--text-2);
}
.course-chip.current {
  background: linear-gradient(135deg, var(--accent), var(--accent-deep));
  color: #fff;
  box-shadow: 0 4px 10px rgba(10, 132, 255, 0.25);
}
.empty-courses { margin: var(--g2) 0 0; font-size: var(--t-callout); color: var(--text-3); }
.tr-summary {
  display: flex;
  align-items: flex-start;
  gap: var(--g2);
  padding: var(--g1) var(--g2);
  font-size: var(--t-callout);
  line-height: var(--lh-callout);
  color: var(--text-2);
  background: rgba(48, 209, 88, 0.06);
  border-radius: var(--r-lg);
  margin-bottom: var(--g2);
  word-break: break-word;
}
.tr-summary .icon-bi { flex: none; margin-top: 2px; }
.tr-summary.failed { background: rgba(255, 159, 10, 0.08); }
</style>
