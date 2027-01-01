<template>
  <!-- 顶栏居中悬浮计时灵动岛：计时未激活时隐藏，紧凑胶囊点击后展开为计时面板 -->
  <Transition name="island-pop">
    <div
      v-if="visible"
      class="timer-island"
      :class="{ 'is-open': expanded, 'is-countdown': isCountdown, 'is-warn': isWarn, 'is-finished': isFinished, 'is-paused': !running && !isFinished }"
    >
      <div class="ti-shell" :class="{ open: expanded }">
        <!-- 紧凑胶囊：主体点击展开，右侧 × 直接关闭计时（运行中 / 结束态都可用） -->
        <div v-if="!expanded" class="ti-mini">
          <button
            type="button"
            class="ti-mini-main"
            :aria-expanded="expanded"
            :aria-label="`${compactLabel} ${displayText}：点击展开计时岛`"
            @click="expanded = true"
          >
            <Icon :name="isCountdown ? 'hourglass' : 'timer'" :size="14" class="ti-mini-ico" />
            <span class="ti-label">{{ compactLabel }}</span>
            <span class="ti-time">{{ displayText }}</span>
            <Icon name="chevron-down" :size="11" class="ti-chevron" />
          </button>
          <button
            type="button"
            class="ti-close"
            :title="isFinished ? '关闭计时提示' : '关闭并清除计时'"
            :aria-label="isFinished ? '关闭计时提示' : '关闭并清除计时'"
            @click.stop="closeIsland"
          >
            <Icon name="x" :size="11" />
          </button>
        </div>

        <!-- 展开面板 -->
        <div v-else class="ti-full" @click="onPanelClick">
          <div class="ti-head">
            <span class="ti-badge">
              <Icon :name="isCountdown ? 'hourglass' : 'timer'" :size="16" color="currentColor" />
            </span>
            <div class="ti-titles">
              <span class="ti-title">{{ titleText }}</span>
              <span class="ti-sub">{{ expandSub }}</span>
            </div>
            <span class="ti-state" :class="{ paused: !running && !isFinished, done: isFinished }">{{ stateText }}</span>
            <button type="button" class="ti-fold" title="收起" aria-label="收起计时岛" @click.stop="expanded = false">
              <Icon name="chevron-up" :size="11" />
            </button>
          </div>

          <div class="ti-main">
            <span class="ti-clock">{{ displayText }}</span>
            <div class="ti-ring-box" :title="ringCaption">
              <div class="ti-ring-wrap">
                <span class="ti-ring" :style="{ '--ti-p': ringPct }" aria-hidden="true" />
                <span class="ti-ring-val">{{ ringPct }}%</span>
              </div>
              <span class="ti-ring-cap">{{ ringCaption }}</span>
            </div>
          </div>

          <div class="ti-foot">
            <span class="ti-status">{{ statusText }}</span>
            <button type="button" class="ti-open" @click.stop="openTimer">
              打开计时器
              <Icon name="chevron-right" :size="10" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
/* 顶栏计时灵动岛
   - 计时器专属形态：不再使用播放器式的唱片、均衡器与进度条
   - 紧凑态显示计时类型图标、状态与当前时间
   - 展开态显示标题、总时长/已过时间、大号数字时钟、圆形进度环与「打开计时器」入口
   - 计时未激活时整个岛淡出隐藏，不占位、不显示时间 */
import { ref, computed, watch } from 'vue'
import Icon from './Icon.vue'
import { useTimer } from '../composables/useTimer.js'

const emit = defineEmits(['open'])
const { mode, running, countdownTotal, countdownSet, elapsedSec, remainingSec, finished, active, formatSeconds, clearTimer } =
  useTimer()

const expanded = ref(false)

const visible = computed(() => active.value)
const isCountdown = computed(() => mode.value === 'countdown')
const isFinished = computed(() => isCountdown.value && finished.value)

const displayText = computed(() => formatSeconds(isCountdown.value ? remainingSec.value : elapsedSec.value))

const isWarn = computed(
  () =>
    isCountdown.value &&
    countdownSet.value &&
    remainingSec.value > 0 &&
    remainingSec.value <= 30,
)

/* 进度：倒计时显示剩余比例，正计时显示当前一分钟内进度 */
const progress = computed(() => {
  if (isCountdown.value) {
    if (!countdownSet.value || countdownTotal.value <= 0) return 0
    return Math.max(0, Math.min(1, remainingSec.value / countdownTotal.value))
  }
  return running.value || elapsedSec.value > 0 ? (elapsedSec.value % 60) / 60 : 0
})
const ringPct = computed(() => Math.round(progress.value * 100))
const ringCaption = computed(() => (isCountdown.value ? '剩余' : '本分钟'))

const compactLabel = computed(() => {
  if (isFinished.value) return '计时结束'
  const base = isCountdown.value ? '倒计时' : '正计时'
  return running.value ? base : '已暂停'
})

const titleText = computed(() => {
  if (isFinished.value) return '倒计时结束'
  return isCountdown.value ? '课堂倒计时' : '课堂正计时'
})

const stateText = computed(() => {
  if (isFinished.value) return '时间到'
  return running.value ? '进行中' : '已暂停'
})

const statusText = computed(() => {
  if (isFinished.value) return '点击打开查看计时器'
  if (isCountdown.value) {
    return running.value
      ? `剩余 ${ringPct.value}% · 后台持续计时`
      : `已暂停 · 剩余 ${ringPct.value}%`
  }
  return running.value ? '进行中 · 后台持续计时' : '已暂停 · 点击继续计时'
})

const expandSub = computed(() => {
  if (isCountdown.value) {
    const total = formatSeconds(countdownTotal.value)
    if (isFinished.value) return `总时长 ${total} · 已结束`
    const used = Math.max(0, countdownTotal.value - remainingSec.value)
    return `已过 ${formatSeconds(used)} / ${total}`
  }
  return `已计时 ${formatSeconds(elapsedSec.value)}`
})

function onPanelClick(e) {
  if (e.target.closest('.ti-open')) return
  expanded.value = false
}

function openTimer() {
  expanded.value = false
  emit('open')
}

/* 紧凑胶囊的 ×：直接清空计时（倒计时 / 正计时一样），岛随之隐藏；
   结束后同样是这个 × 关掉提醒（并通知父级收起「时间到」弹窗），不需要再进计时器页重置 */
function closeIsland() {
  expanded.value = false
  clearTimer()
  emit('close')
}

watch(visible, (v) => {
  if (!v) expanded.value = false
})
</script>

<style scoped>
.timer-island {
  /* 墨色胶囊：平时纸色图文；最后 30 秒与到点整颗切成信号红 + 反白图文 */
  --ti-acc: var(--paper);
  --ti-fg: var(--paper);
  width: 172px;
  height: var(--bar-h);
  position: relative;
  pointer-events: none;
}
.timer-island.is-warn,
.timer-island.is-finished {
  --ti-acc: var(--on-accent);
  --ti-fg: var(--on-accent);
}

/* 出现 / 消失：上浮淡入，退场 75% 时长 */
.island-pop-enter-active {
  transition: opacity var(--dur-3) var(--ease-out), transform var(--dur-3) var(--ease-out);
}
.island-pop-leave-active {
  transition: opacity var(--dur-exit) var(--ease-in), transform var(--dur-exit) var(--ease-in);
}
.island-pop-enter-from,
.island-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

/* 胶囊外壳：展开时从顶边向下对称生长 */
.ti-shell {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 172px;
  height: var(--bar-h);
  box-sizing: border-box;
  border-radius: var(--r-pill);
  background: var(--ink);
  border: 0;
  pointer-events: auto;
  overflow: hidden;
  transition: width var(--dur-3) var(--ease-out), height var(--dur-3) var(--ease-out),
    border-radius var(--dur-3) var(--ease-out), background var(--dur-1) var(--ease-out-quart);
}
.timer-island.is-warn .ti-shell,
.timer-island.is-finished .ti-shell {
  background: var(--accent);
}
.ti-shell.open {
  width: 300px;
  height: 170px;
  border-radius: var(--r-3xl);
}

/* ── 紧凑态 ── */
.ti-mini {
  width: 100%;
  height: var(--bar-h);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 9px 0 12px;
  box-sizing: border-box;
  color: var(--ti-fg);
}
.ti-mini-main {
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  background: transparent;
  border: none;
  color: inherit;
  cursor: pointer;
  font-family: var(--font-sans, system-ui);
}
.ti-mini-ico {
  flex: none;
  color: var(--ti-acc);
  display: inline-flex;
  align-items: center;
}
.ti-label {
  flex: 1;
  min-width: 0;
  text-align: left;
  font-size: var(--fs-md);
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ti-time {
  flex: none;
  font-size: 15px;
  font-weight: 760;
  color: var(--ti-acc);
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}
.ti-chevron {
  flex: none;
  color: color-mix(in oklch, var(--ti-fg) 68%, transparent);
  display: inline-flex;
  align-items: center;
}
/* 结束态：不再显示 00:00，整条改为「计时结束」+ ×（对齐系统灵动岛的结束样式） */
.timer-island.is-finished .ti-time {
  display: none;
}
/* 紧凑胶囊右侧的关闭钮：圆形反白 ×，点一下清空计时并收起灵动岛 */
.ti-close {
  position: relative;
  flex: none;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 50%;
  background: color-mix(in oklch, var(--ti-acc) 20%, transparent);
  color: var(--ti-acc);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background var(--dur-1) var(--ease-out-quart), transform var(--dur-1) var(--ease-out-quart);
}
/* 触控热区：视觉 22px → 可点区域 36px（≈屏幕 44px） */
.ti-close::after {
  content: '';
  position: absolute;
  inset: -7px;
}
@media (hover: hover) {
  .ti-close:hover {
    background: color-mix(in oklch, var(--ti-acc) 34%, transparent);
  }
}
.ti-close:active {
  transform: scale(var(--press-scale));
}

/* ── 展开态 ──
   内容框固定为面板尺寸（300×170）并水平居中：展开时外壳从胶囊尺寸用与收起相同的曲线平滑长大，
   overflow 裁切让内容随之显露；内容自身不重排、不缩放、不淡入、不延迟 */
.ti-full {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 300px;
  height: 170px;
  padding: 14px 18px 13px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.ti-head {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.ti-badge {
  width: 34px;
  height: 34px;
  border-radius: var(--r-md);
  flex: none;
  display: grid;
  place-items: center;
  background: color-mix(in oklch, var(--ti-acc) 18%, transparent);
  color: var(--ti-acc);
}
.ti-titles {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ti-title {
  font: 600 var(--fs-lg)/1.2 var(--font-sans, system-ui);
  color: var(--ti-fg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ti-sub {
  font: 500 var(--fs-xs)/1.25 var(--font-sans, system-ui);
  color: color-mix(in oklch, var(--ti-fg) 68%, transparent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.ti-state {
  flex: none;
  padding: 3px 7px;
  border-radius: var(--r-pill);
  background: color-mix(in oklch, var(--ti-acc) 18%, transparent);
  color: var(--ti-acc);
  font: 600 var(--fs-2xs)/1.2 var(--font-sans, system-ui);
  white-space: nowrap;
}
.ti-state.paused {
  background: color-mix(in oklch, var(--ti-acc) 12%, transparent);
  color: color-mix(in oklch, var(--ti-acc) 72%, transparent);
}
.ti-fold {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: var(--r-sm);
  border: none;
  background: color-mix(in oklch, var(--ti-acc) 14%, transparent);
  color: color-mix(in oklch, var(--ti-acc) 72%, transparent);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background var(--dur-1) var(--ease-out-quart), color var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .ti-fold:hover {
    background: color-mix(in oklch, var(--ti-acc) 24%, transparent);
    color: var(--ti-acc);
  }
}

.ti-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 0 2px 0 2px;
  min-height: 56px;
}
.ti-clock {
  font: 700 40px/1 var(--font-sans, system-ui);
  color: var(--ti-acc);
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.ti-ring-box {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.ti-ring-wrap {
  position: relative;
  width: 50px;
  height: 50px;
  display: grid;
  place-items: center;
}
.ti-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(var(--ti-acc) calc(var(--ti-p, 0) * 1%), color-mix(in oklch, var(--ti-acc) 20%, transparent) 0);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 5.5px), #000 calc(100% - 5px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 5.5px), #000 calc(100% - 5px));
  transition: background 0.3s linear;
}
.ti-ring-val {
  position: relative;
  font: 700 var(--fs-xs)/1 var(--font-sans, system-ui);
  color: var(--ti-acc);
  font-variant-numeric: tabular-nums;
}
.ti-ring-cap {
  font: 500 var(--fs-2xs)/1 var(--font-sans, system-ui);
  color: color-mix(in oklch, var(--ti-acc) 68%, transparent);
  transform: scale(0.95);
}

.ti-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.ti-status {
  flex: 1;
  min-width: 0;
  font: 500 var(--fs-2xs)/1.2 var(--font-sans, system-ui);
  color: color-mix(in oklch, var(--ti-acc) 68%, transparent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.ti-open {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px 6px 3px 7px;
  border-radius: var(--r-pill);
  border: none;
  background: color-mix(in oklch, var(--ti-acc) 16%, transparent);
  color: var(--ti-acc);
  font: 600 var(--fs-2xs)/1.2 var(--font-sans, system-ui);
  cursor: pointer;
  white-space: nowrap;
  transition: background var(--dur-1) var(--ease-out-quart), transform var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .ti-open:hover {
    background: color-mix(in oklch, var(--ti-acc) 26%, transparent);
  }
}
.ti-open:active {
  transform: scale(var(--press-scale));
}
/* 触控热区：视觉 22px → 可点区域 36px（≈屏幕 44px） */
.ti-fold {
  position: relative;
}
.ti-fold::after {
  content: '';
  position: absolute;
  inset: -7px;
}
.ti-mini-main:focus-visible,
.ti-close:focus-visible,
.ti-open:focus-visible,
.ti-fold:focus-visible {
  outline: 2px solid var(--ti-acc);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .ti-shell,
  .island-pop-enter-active,
  .island-pop-leave-active {
    transition-duration: 0.01ms !important;
  }
}
</style>
