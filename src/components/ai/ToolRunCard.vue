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
        <button class="tc-open-btn" @click="openTimer">
          <Icon name="timer" :size="14" /> 打开计时器
        </button>
      </div>
    </div>

    <!-- 计时控制卡片 -->
    <div v-else-if="cardType === 'timer-control'" class="tool-card tc-control-card">
      <Icon :name="card.action === 'pause' ? 'pause' : 'refresh'" :size="17" color="var(--accent)" />
      <span class="tc-ctrl-text">{{ card.action === 'pause' ? '计时器已暂停' : '计时器已重置' }}</span>
      <button class="link-btn" @click="openTimer">打开计时器</button>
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
        <button class="tc-action-btn" @click="rollAgain">
          <Icon name="dice" :size="13" /> 大屏再抽一次
        </button>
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
      <button v-if="card.toolId" class="link-btn" @click="openTool(card.toolId)">再次打开</button>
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
  border-radius: 16px;
  padding: 11px 12px;
  box-shadow: var(--glass-shadow);
  margin-bottom: 8px;
  max-width: 100%;
  box-sizing: border-box;
}
.tc-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tc-icon {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: linear-gradient(135deg, var(--accent), var(--accent-deep));
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.roll-icon { background: linear-gradient(135deg, #bf5af2, #8e4de8); }
.sched-icon { background: linear-gradient(135deg, var(--teal), #2fb8a8); }
.tc-title {
  font-size: var(--fs-lg);
  font-weight: 700;
  color: var(--text-1);
  flex: 1;
  min-width: 0;
}
.tc-state {
  font-size: var(--fs-sm);
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--inset);
  color: var(--text-2);
}
.tc-state.running { background: rgba(48, 209, 88, 0.14); color: #1da447; }
.tc-state.done { background: rgba(255, 59, 48, 0.13); color: var(--red); }
.tc-body {
  margin-top: 9px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
.tc-clock {
  font-size: var(--fs-5xl);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  color: var(--text-1);
  line-height: 1.15;
}
.tc-clock.urgent { color: var(--red); }
.tc-meta {
  display: flex;
  gap: 10px;
  font-size: var(--fs-sm);
  color: var(--text-3);
  flex-wrap: wrap;
}
.tc-open-btn,
.tc-action-btn {
  margin-top: 7px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 29px;
  padding: 0 11px;
  border-radius: 9px;
  font-size: var(--fs-md);
  font-weight: 650;
  color: var(--accent);
  background: var(--accent-soft);
  transition: transform var(--dur-2) var(--ease-apple);
}
.tc-open-btn:hover, .tc-action-btn:hover { background: rgba(10, 132, 255, 0.18); }
.tc-open-btn:active, .tc-action-btn:active { transform: scale(var(--press-scale)); }
.tc-control-card {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tc-ctrl-text {
  flex: 1;
  min-width: 0;
  font-size: var(--fs-lg);
  font-weight: 600;
  color: var(--text-1);
}
.link-btn {
  font-size: var(--fs-md);
  font-weight: 600;
  color: var(--accent);
  padding: 4px 8px;
  border-radius: 7px;
  background: var(--accent-soft);
  flex: none;
}
.link-btn:hover { background: rgba(10, 132, 255, 0.18); }
.refill-tag {
  font-size: var(--fs-xs);
  color: var(--purple);
  background: rgba(191, 90, 242, 0.14);
  padding: 2px 7px;
  border-radius: 999px;
  font-weight: 600;
}
.stu-list {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 10px;
}
.stu-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 5px;
  border-radius: 999px;
  background: var(--accent-soft);
  border: 1px solid rgba(10, 132, 255, 0.16);
}
.stu-num {
  min-width: 21px;
  height: 21px;
  padding: 0 4px;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--accent), var(--accent-deep));
  color: #fff;
  font-size: var(--fs-sm);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.stu-name {
  font-size: var(--fs-lg);
  font-weight: 700;
  color: var(--text-1);
}
.tc-footer {
  margin-top: 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.tc-footer .tc-action-btn { margin-top: 0; }
.tc-tip { font-size: var(--fs-sm); color: var(--text-3); }
.weather-card {
  display: flex;
  align-items: center;
  gap: 12px;
  background: linear-gradient(135deg, rgba(10, 132, 255, 0.12), rgba(50, 200, 230, 0.1)), var(--widget-top);
}
.w-icon { flex: none; display: flex; align-items: center; justify-content: center; }
.w-main { flex: 1; min-width: 0; }
.w-top { display: flex; align-items: center; gap: 8px; }
.w-top b { font-size: var(--fs-lg); color: var(--text-1); }
.w-top span { font-size: var(--fs-md); color: var(--text-2); }
.w-temp-row { display: flex; align-items: baseline; gap: 10px; margin-top: 3px; flex-wrap: wrap; }
.w-temp-row strong { font-size: 26px; font-weight: 800; color: var(--accent); line-height: 1.1; }
.w-hl { font-size: var(--fs-sm); color: var(--text-3); }
.sched-count { font-size: var(--fs-sm); color: var(--text-3); }
.course-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.course-chip {
  font-size: var(--fs-md);
  font-weight: 600;
  padding: 4px 9px;
  border-radius: 8px;
  background: var(--inset);
  color: var(--text-2);
}
.course-chip.current {
  background: linear-gradient(135deg, var(--accent), var(--accent-deep));
  color: #fff;
  box-shadow: 0 4px 10px rgba(10, 132, 255, 0.25);
}
.empty-courses { margin-top: 8px; font-size: var(--fs-md); color: var(--text-3); }
.tr-summary {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 8px;
  font-size: var(--fs-md);
  line-height: 1.5;
  color: var(--text-2);
  background: rgba(48, 209, 88, 0.06);
  border-radius: 10px;
  margin-bottom: 6px;
  word-break: break-word;
}
.tr-summary .icon-bi { flex: none; margin-top: 1px; }
.tr-summary.failed { background: rgba(255, 159, 10, 0.08); }
</style>
