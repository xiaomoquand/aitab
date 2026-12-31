<template>
  <div class="dc-root">
    <!-- 预览卡片：与主页小组件同源状态，复用同一张 CountdownCard -->
    <CountdownCard
      class="dc-preview"
      :event="eventName"
      :date="state.date"
      :date-text="targetText"
      :weekday="weekday"
      :mode="info.mode"
      :number="info.number"
      :cols="5"
      :rows="1"
      :foot="state.showOnHome ? '正在主页显示小组件' : '未在主页显示小组件'"
    />

    <!-- 设置 -->
    <div class="card dc-form">
      <p class="dc-sec">倒计时事件</p>
      <input
        v-model="state.event"
        class="form-input"
        maxlength="24"
        placeholder="例如：期末考试、元旦、运动会"
        aria-label="倒计时事件名称"
      />

      <p class="dc-sec">目标日期</p>
      <input v-model="state.date" type="date" class="form-input dc-date-input" aria-label="目标日期" />
      <div class="dc-quick">
        <button type="button" class="chip" @click="setOffset(1)">明天</button>
        <button type="button" class="chip" @click="setOffset(7)">一周后</button>
        <button type="button" class="chip" @click="setOffset(30)">30 天后</button>
        <button type="button" class="chip" @click="setOffset(100)">100 天后</button>
        <button type="button" class="chip" @click="setNewYear">下一个元旦</button>
        <button type="button" class="chip" @click="setDefaultExam">期末</button>
        <button type="button" class="chip ghost" @click="state.date = ''">清除日期</button>
      </div>

      <div class="dc-widget-row">
        <div class="dc-wr-meta">
          <span class="dc-wr-ico"><Icon name="grid" :size="15" color="var(--accent)" /></span>
          <div>
            <b>在主页显示小组件</b>
            <span>关闭后主页隐藏，倒计时设置仍保留</span>
          </div>
        </div>
        <UiSwitch v-model="state.showOnHome" label="在主页显示日期倒计时小组件" />
      </div>
    </div>

    <div class="dc-actions">
      <button type="button" class="btn btn-primary btn-block" @click="goHome">
        <Icon name="home" :size="16" /> 前往主页查看小组件
      </button>
    </div>

    <div class="dc-tip">
      <Icon name="info" :size="14" color="var(--accent)" />
      <span>修改会自动保存；按本地日期计算，每天自动更新，无需手动刷新。</span>
    </div>
  </div>
</template>

<script setup>
import Icon from '../Icon.vue'
import CountdownCard from '../CountdownCard.vue'
import UiSwitch from '../ui/UiSwitch.vue'
import { navigateTo } from '../../services/toolBus.js'
import { useDateCountdown, formatYmd } from '../../composables/useDateCountdown.js'
import { playClick } from '../../services/sound.js'

const { state, info, eventName, targetText, weekday } = useDateCountdown()

function setOffset(days) {
  playClick()
  const d = new Date()
  d.setDate(d.getDate() + Number(days || 0))
  state.date = formatYmd(d)
}
function setNewYear() {
  playClick()
  const now = new Date()
  state.date = `${now.getFullYear() + 1}-01-01`
}
function setDefaultExam() {
  playClick()
  const now = new Date()
  // 取当前日期所在学期的期末大致日期：1 月 15 日（若已过则取明年）
  const y = now.getMonth() === 0 && now.getDate() <= 15 ? now.getFullYear() : now.getFullYear() + 1
  state.date = `${y}-01-15`
  if (!state.event.trim()) state.event = '期末考试'
}
function goHome() {
  playClick()
  navigateTo('home')
}
</script>

<style scoped>
.dc-root { display: flex; flex-direction: column; gap: var(--g3); padding-bottom: var(--g2); }

.dc-preview {
  height: 228px;
  flex: none;
}

.dc-form { padding: var(--g4); }
.dc-sec { font-size: var(--t-footnote); line-height: var(--lh-footnote); font-weight: var(--fw-semibold); color: var(--text-3); margin-bottom: var(--g2); }
.dc-sec + .form-input { margin-bottom: var(--g3); }
.dc-date-input { margin-bottom: var(--g3); }
.dc-quick { display: flex; flex-wrap: wrap; gap: var(--g2); margin-bottom: var(--g4); }
.dc-quick .chip { cursor: pointer; }
.dc-quick .chip.ghost { color: var(--text-3); }
/* 开关行：与设置页 .ui-row 同一几何（图标 32 + 间隙 12 + 文案 + 开关） */
.dc-widget-row {
  display: flex; align-items: center; justify-content: space-between; gap: var(--g3);
  min-height: 56px;
  padding: var(--g3); border-radius: var(--r-2xl); background: var(--fill-1);
}
.dc-wr-meta { display: flex; align-items: center; gap: var(--g3); min-width: 0; }
.dc-wr-ico {
  width: 32px; height: 32px; border-radius: var(--r-md); flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--accent-soft);
}
.dc-wr-meta b { display: block; font-size: var(--t-body); line-height: var(--lh-body); font-weight: var(--fw-semibold); color: var(--text-1); }
.dc-wr-meta span { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3); margin-top: var(--gh); }

.dc-actions { display: flex; }
.dc-tip { display: flex; align-items: flex-start; gap: var(--g2); font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-3); padding: 0 var(--g1); }
.dc-tip .icon-bi { flex: none; margin-top: var(--gh); }
</style>
