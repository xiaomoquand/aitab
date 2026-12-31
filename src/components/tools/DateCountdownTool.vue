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
        <button
          type="button"
          class="dc-switch"
          :class="{ on: state.showOnHome }"
          role="switch"
          :aria-checked="state.showOnHome ? 'true' : 'false'"
          aria-label="在主页显示日期倒计时小组件"
          @click="state.showOnHome = !state.showOnHome"
        >
          <span />
        </button>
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
.dc-root { display: flex; flex-direction: column; gap: 12px; padding-bottom: 8px; }

.dc-preview {
  height: 228px;
  flex: none;
}

.dc-form { padding: 15px 15px 16px; }
.dc-sec { font-size: var(--fs-sm); font-weight: 700; color: var(--text-3); margin-bottom: 6px; }
.dc-sec + .form-input { margin-bottom: 12px; }
.dc-date-input { margin-bottom: 10px; }
.dc-quick { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 14px; }
.dc-quick .chip { cursor: pointer; }
.dc-quick .chip.ghost { color: var(--text-3); }
.dc-widget-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 11px 12px; border-radius: 16px; background: var(--inset);
}
.dc-wr-meta { display: flex; align-items: center; gap: 9px; min-width: 0; }
.dc-wr-ico {
  width: 30px; height: 30px; border-radius: 10px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--accent-soft);
}
.dc-wr-meta b { display: block; font-size: var(--fs-lg); font-weight: 700; color: var(--text-1); }
.dc-wr-meta span { display: block; font-size: var(--fs-sm); color: var(--text-3); margin-top: 2px; line-height: 1.4; }
.dc-switch {
  position: relative; flex: none; width: 46px; height: 27px; border-radius: 999px;
  background: rgba(120, 120, 128, 0.28); border: none; cursor: pointer;
  transition: background 0.24s ease;
}
.dc-switch span {
  position: absolute; top: 3px; left: 3px; width: 21px; height: 21px; border-radius: 50%;
  background: #fff; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}
.dc-switch.on { background: var(--accent); }
.dc-switch.on span { transform: translateX(19px); }

.dc-actions { display: flex; }
.dc-tip { display: flex; align-items: flex-start; gap: 6px; font-size: var(--fs-sm); line-height: 1.55; color: var(--text-3); padding: 0 4px; }
.dc-tip .icon-bi { flex: none; margin-top: 1px; }
</style>
