<template>
  <div
    class="cd-card"
    :class="['mode-' + mode, 'len-' + numLen]"
    :data-cols="cols"
    :data-rows="rows"
  >
    <!-- 装饰层：右上柔光 + 同心涟漪（呼应倒计时的时间感），全部纯 CSS，不参与交互 -->
    <span class="cd-deco" aria-hidden="true">
      <span class="cd-orb" />
      <span class="cd-ripple" />
    </span>

    <header class="cd-top">
      <span class="cd-event">
        <span class="cd-ico"><Icon name="hourglass" :size="15" /></span>
        <b class="cd-name">{{ event }}</b>
      </span>
      <!-- 宽卡（≥4 列）由右侧日期牌承载日期；窄卡（3 列）才在顶栏显示文字日期 -->
      <span v-if="mode !== 'unset'" class="cd-date">{{ dateLine }}</span>
    </header>

    <div class="cd-body">
      <div class="cd-hero">
        <template v-if="mode === 'unset'">
          <span class="cd-cap">倒计时</span>
          <span class="cd-unset">未设置目标日期</span>
        </template>
        <template v-else-if="mode === 'today'">
          <span class="cd-cap">目标日已到</span>
          <span class="cd-today">今天</span>
        </template>
        <template v-else>
          <span class="cd-cap">{{ mode === 'future' ? '距离目标日还有' : '目标日已过去' }}</span>
          <span class="cd-val">
            <span class="cd-num">{{ number }}</span>
            <span class="cd-unit">天</span>
          </span>
        </template>
        <!-- 窄卡（2 列）放不下右侧日期牌，日期改到数值下方一行 -->
        <span v-if="mode !== 'unset'" class="cd-sub">{{ dateLine }}</span>
        <!-- 大尺寸（2/3 行）再给一行「周 + 天」的折算，填满纵向留白 -->
        <span v-if="weeksText" class="cd-weeks">{{ weeksText }}</span>
      </div>

      <div v-if="plate" class="cd-plate" aria-hidden="true">
        <span class="cd-plate-m">{{ plate.month }}</span>
        <span class="cd-plate-d">{{ plate.day }}</span>
        <span v-if="weekday" class="cd-plate-w">{{ weekday }}</span>
      </div>
    </div>

    <footer class="cd-foot">
      <span class="cd-foot-text">{{ footText }}</span>
      <span class="cd-go" aria-hidden="true"><Icon name="chevron-right" :size="11" /></span>
    </footer>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Icon from './Icon.vue'

/* 日期倒计时卡片：首页小组件与工具页预览共用同一套视觉。
   尺寸由 cols（2 / 3 / 4 / 6 列，6 列 = 整行）与 rows（1 / 2 / 3 行）驱动，样式里按属性切换变量。 */
const props = defineProps({
  event: { type: String, default: '目标日' },
  date: { type: String, default: '' }, // YYYY-MM-DD
  dateText: { type: String, default: '' }, // 2027年1月30日
  weekday: { type: String, default: '' },
  mode: { type: String, default: 'future' }, // future | today | past | unset
  number: { type: [Number, String], default: null },
  cols: { type: Number, default: 6 },
  rows: { type: Number, default: 1 },
  foot: { type: String, default: '' },
})

/* 数字位数：3 位数（如 100 天）在窄卡/大行高下需要降一档字号 */
const numLen = computed(() => {
  if (props.mode !== 'future' && props.mode !== 'past') return 0
  return String(props.number ?? '').length
})

const dateLine = computed(
  () => props.dateText + (props.weekday ? ' · ' + props.weekday : ''),
)

/* 右侧日期牌：2027年1月 / 30 / 周六 */
const plate = computed(() => {
  if (props.mode === 'unset') return null
  let m = String(props.date || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!m) m = String(props.dateText || '').match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/)
  if (!m) return null
  return {
    month: `${m[1]}年${Number(m[2])}月`,
    day: String(Number(m[3])),
  }
})

/* 大尺寸副信息：4 周零 2 天（不满 1 周或整周时不显示） */
const weeksText = computed(() => {
  if (props.mode !== 'future' && props.mode !== 'past') return ''
  const n = Number(props.number)
  if (!Number.isFinite(n) || n < 7) return ''
  const w = Math.floor(n / 7)
  const d = n % 7
  if (!d) return `${w} 周`
  return `${w} 周零 ${d} 天`
})

const footText = computed(() => {
  if (props.foot) return props.foot
  return props.mode === 'unset' ? '点击卡片前往设置日期' : '点击卡片修改事件与日期'
})
</script>

<style scoped>
/* ============================================================
   日期倒计时卡片 — 瑞士海报式扁平：墨色卡 + 纸面日期牌
   纯色、发丝线、等宽数字；无渐变 / 无阴影 / 无模糊 / 无装饰层。
   模式只换配色：future 墨色 · today 信号红 · past 纸灰 · unset 虚线纸面。
   ============================================================ */
.cd-card {
  /* 尺寸变量：默认按 6 列 × 1 行（首页整行小组件）；4 / 3 / 2 列在下方按属性收缩 */
  --cd-num: 90px;
  --cd-unit: 18px;
  --cd-unit-lift: -2px;
  --cd-today: 64px;
  --cd-unset: 26px;
  --cd-name: var(--fs-2xl);
  --cd-cap: var(--fs-md);
  --cd-cap-ls: 0.1em;
  --cd-ico: 28px;
  --cd-pad: 16px 20px 16px;
  --cd-plate-w: 92px;
  --cd-plate-d: 40px;
  --cd-plate-m: var(--fs-xs);
  --cd-plate-wk: var(--fs-sm);

  /* 配色：future = 墨色卡反白（两种主题下都固定为墨底纸字，深色下靠发丝线勾边） */
  --cd-bg: var(--n-15);
  --cd-fg: var(--n-98);
  --cd-fg-2: var(--n-72);
  --cd-fg-3: var(--n-58);
  --cd-surface: var(--n-24);
  --cd-line: var(--n-30);
  --cd-ico-bg: var(--accent);
  --cd-ico-fg: var(--on-accent);
  --cd-border: var(--n-15);

  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: var(--cd-pad);
  border-radius: var(--r-3xl);
  overflow: hidden;
  color: var(--cd-fg);
  font-family: var(--font-sans);
  background: var(--cd-bg);
  border: 1px solid var(--cd-border);
  transition: background var(--dur-3) var(--ease-out);
}

/* 深色主题：墨色卡与纸面同明度，用 n-30 发丝线勾出边界（今日 / 过去 / 未设置模式有自己的描边，写在后面覆盖） */
[data-theme='dark'] .cd-card {
  --cd-border: var(--n-30);
}

/* ---------- 模式配色 ---------- */
.cd-card.mode-today {
  --cd-bg: var(--accent);
  --cd-fg: var(--on-accent);
  --cd-fg-2: color-mix(in oklch, var(--on-accent) 86%, var(--accent));
  --cd-fg-3: color-mix(in oklch, var(--on-accent) 72%, var(--accent));
  --cd-surface: color-mix(in oklch, var(--on-accent) 18%, var(--accent));
  --cd-line: color-mix(in oklch, var(--on-accent) 34%, var(--accent));
  --cd-ico-bg: var(--on-accent);
  --cd-ico-fg: var(--accent);
  --cd-border: var(--accent);
}
.cd-card.mode-past {
  --cd-bg: var(--paper-3);
  --cd-fg: var(--ink);
  --cd-fg-2: var(--ink-2);
  --cd-fg-3: var(--ink-3);
  --cd-surface: var(--paper);
  --cd-line: var(--rule);
  --cd-ico-bg: var(--paper);
  --cd-ico-fg: var(--ink);
  --cd-border: var(--rule);
}
.cd-card.mode-unset {
  --cd-bg: var(--paper-2);
  --cd-fg: var(--ink);
  --cd-fg-2: var(--ink-2);
  --cd-fg-3: var(--ink-3);
  --cd-surface: var(--paper);
  --cd-line: var(--rule);
  --cd-ico-bg: var(--paper);
  --cd-ico-fg: var(--ink-2);
  --cd-border: var(--rule);
}

/* 装饰层：瑞士规范零装饰，不渲染 */
.cd-deco {
  display: none;
}

/* ---------- 顶栏 ---------- */
.cd-top {
  position: relative;
  z-index: 1;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
}
.cd-event {
  display: inline-flex;
  align-items: center;
  gap: var(--g2);
  min-width: 0;
}
.cd-ico {
  width: var(--cd-ico);
  height: var(--cd-ico);
  border-radius: var(--r-md);
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--cd-ico-fg);
  background: var(--cd-ico-bg);
}
.cd-name {
  font-size: var(--cd-name);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.01em;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--cd-fg);
}
.cd-date {
  display: none;
  flex: none;
  font-size: var(--fs-md);
  font-weight: 500;
  color: var(--cd-fg-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

/* ---------- 主体 ---------- */
.cd-body {
  position: relative;
  z-index: 1;
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g4);
  min-height: 0;
  padding: var(--g1) 0;
}
.cd-hero {
  display: flex;
  flex-direction: column;
  gap: var(--gh);
  min-width: 0;
}
.cd-cap {
  font-size: var(--cd-cap);
  font-weight: 600;
  letter-spacing: var(--cd-cap-ls);
  line-height: 1.35;
  color: var(--cd-fg-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cd-val {
  display: flex;
  align-items: baseline;
  gap: var(--g2);
  min-width: 0;
}
.cd-num {
  font-size: var(--cd-num);
  font-weight: 800;
  line-height: 0.88;
  letter-spacing: -0.045em;
  font-variant-numeric: tabular-nums;
  color: var(--cd-fg);
}
.cd-unit {
  font-size: var(--cd-unit);
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--cd-fg-2);
  transform: translateY(var(--cd-unit-lift));
}
.cd-weeks {
  display: none;
  align-self: flex-start;
  margin-top: var(--g2);
  padding: var(--g1) var(--g3);
  border-radius: var(--r-pill);
  font-size: var(--fs-md);
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.4;
  color: var(--cd-fg);
  background: var(--cd-surface);
  border: 1px solid var(--cd-line);
  white-space: nowrap;
}
.cd-card[data-rows='2'] .cd-weeks,
.cd-card[data-rows='3'] .cd-weeks {
  display: inline-flex;
  align-items: center;
}
.cd-sub {
  display: none;
  margin-top: var(--g1);
  font-size: var(--fs-sm);
  font-weight: 500;
  letter-spacing: 0;
  color: var(--cd-fg-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.cd-today {
  font-size: var(--cd-today);
  font-weight: 800;
  line-height: 0.98;
  letter-spacing: -0.01em;
  color: var(--cd-fg);
}
.cd-unset {
  font-size: var(--cd-unset);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.01em;
  color: var(--cd-fg);
}

/* 目标日期牌：纸面日期块（年/月、日、星期），发丝线描边 */
.cd-plate {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: var(--cd-plate-w);
  padding: var(--g2) var(--g1);
  border-radius: var(--r-2xl);
  background: var(--cd-surface);
  border: 1px solid var(--cd-line);
}
.cd-plate-m {
  font-size: var(--cd-plate-m);
  font-weight: 600;
  letter-spacing: 0.03em;
  line-height: 1.4;
  color: var(--cd-fg-2);
  white-space: nowrap;
}
.cd-plate-d {
  font-size: var(--cd-plate-d);
  font-weight: 800;
  line-height: 1.04;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--cd-fg);
  margin: var(--gh) 0;
}
.cd-plate-w {
  font-size: var(--cd-plate-wk);
  font-weight: 600;
  line-height: 1.3;
  color: var(--cd-fg-2);
}

/* ---------- 底栏 ---------- */
.cd-foot {
  position: relative;
  z-index: 1;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
}
.cd-foot-text {
  font-size: var(--fs-md);
  color: var(--cd-fg-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cd-go {
  width: 24px;
  height: 24px;
  border-radius: var(--r-pill);
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--cd-fg);
  background: var(--cd-surface);
  border: 1px solid var(--cd-line);
  transition: transform var(--dur-2) var(--ease-out), background var(--dur-2) var(--ease-out);
}
@media (hover: hover) {
  .cd-card:hover .cd-go {
    transform: translateX(2px);
  }
}

/* ============================================================
   尺寸适配：6 列网格下的 2 / 3 / 4 / 6 列 × 1 / 2 / 3 行
   ============================================================ */

/* ---- 行高放大：2 行（114×2+12 = 240 高，6 列整行基准） ---- */
.cd-card[data-rows='2'] {
  --cd-num: 104px;
  --cd-unit: 20px;
  --cd-unit-lift: -4px;
  --cd-today: 76px;
  --cd-unset: 28px;
  --cd-pad: 16px 20px 16px;
  --cd-cap: var(--fs-lg);
  --cd-plate-w: 108px;
  --cd-plate-d: 50px;
  --cd-plate-m: var(--fs-xs);
  --cd-plate-wk: var(--fs-sm);
}
.cd-card[data-rows='2'] .cd-body {
  padding: var(--g2) 0;
}
.cd-card[data-rows='2'] .cd-plate {
  padding: var(--g2) var(--g1);
  border-radius: var(--r-2xl);
}
/* ---- 行高放大：3 行（114×3+24 = 366 高，6 列整行基准） ---- */
.cd-card[data-rows='3'] {
  --cd-num: 138px;
  --cd-unit: 24px;
  --cd-unit-lift: -5px;
  --cd-today: 100px;
  --cd-unset: 32px;
  --cd-pad: 18px 24px 18px;
  --cd-cap: var(--fs-xl);
  --cd-name: var(--fs-2xl);
  --cd-plate-w: 134px;
  --cd-plate-d: 60px;
  --cd-plate-m: var(--fs-sm);
  --cd-plate-wk: var(--fs-md);
}
.cd-card[data-rows='3'] .cd-body {
  padding: var(--g3) 0;
}
.cd-card[data-rows='3'] .cd-plate {
  padding: var(--g3) var(--g1);
  border-radius: var(--r-3xl);
}
/* 3 位数：整行 3 行高时数字降一档，避免顶到日期牌 */
.cd-card[data-rows='3'].len-3 {
  --cd-num: 112px;
}

/* ---- 4 列（356）：保留日期牌的紧凑版 ---- */
.cd-card[data-cols='4'] {
  --cd-num: 78px;
  --cd-unit: 16px;
  --cd-today: 56px;
  --cd-unset: 22px;
  --cd-name: var(--fs-xl);
  --cd-ico: 26px;
  --cd-pad: 16px 16px 16px;
  --cd-plate-w: 86px;
  --cd-plate-d: 38px;
}
.cd-card[data-cols='4'][data-rows='2'] {
  --cd-num: 92px;
  --cd-unit: 18px;
  --cd-unit-lift: -3px;
  --cd-today: 68px;
  --cd-unset: 24px;
  --cd-pad: 14px 16px 14px;
  --cd-plate-w: 96px;
  --cd-plate-d: 44px;
}
.cd-card[data-cols='4'][data-rows='3'] {
  --cd-num: 118px;
  --cd-unit: 22px;
  --cd-unit-lift: -4px;
  --cd-today: 84px;
  --cd-unset: 26px;
  --cd-pad: 16px 20px 16px;
  --cd-name: var(--fs-xl);
  --cd-plate-w: 100px;
  --cd-plate-d: 52px;
}
.cd-card[data-cols='4'].len-3[data-rows='2'] {
  --cd-num: 74px;
}
.cd-card[data-cols='4'].len-3[data-rows='3'] {
  --cd-num: 92px;
}

/* ---- 3 列（263）：隐藏日期牌，日期回到顶栏 ---- */
.cd-card[data-cols='3'] {
  --cd-num: 66px;
  --cd-unit: 15px;
  --cd-today: 48px;
  --cd-unset: 19px;
  --cd-name: var(--fs-xl);
  --cd-ico: 24px;
  --cd-pad: 12px 12px 12px;
  --cd-plate-w: 0px;
}
.cd-card[data-cols='3'] .cd-plate {
  display: none;
}
.cd-card[data-cols='3'] .cd-date {
  display: block;
  font-size: var(--fs-xs);
}
.cd-card[data-cols='3'] .cd-event {
  gap: var(--g2);
}
.cd-card[data-cols='3'] .cd-foot-text {
  font-size: var(--fs-xs);
}
.cd-card[data-cols='3'] .cd-go {
  width: 22px;
  height: 22px;
}
.cd-card[data-cols='3'][data-rows='2'] {
  --cd-num: 84px;
  --cd-unit: 17px;
  --cd-today: 58px;
  --cd-unset: 20px;
  --cd-pad: 14px 14px 12px;
}
.cd-card[data-cols='3'][data-rows='3'] {
  --cd-num: 112px;
  --cd-unit: 20px;
  --cd-today: 76px;
  --cd-unset: 24px;
  --cd-pad: 16px 16px 14px;
}
.cd-card[data-cols='3'].len-3[data-rows='3'] {
  --cd-num: 88px;
}

/* ---- 2 列（171）：竖向小卡，隐藏日期，日期改到数值下方一行 ---- */
.cd-card[data-cols='2'] {
  --cd-num: 54px;
  --cd-unit: var(--fs-lg);
  --cd-today: 40px;
  --cd-unset: 16px;
  --cd-name: var(--fs-lg);
  --cd-cap: var(--fs-sm);
  --cd-cap-ls: 0.06em;
  --cd-ico: 24px;
  --cd-pad: 12px 12px 12px;
}
.cd-card[data-cols='2'] .cd-plate,
.cd-card[data-cols='2'] .cd-date {
  display: none;
}
.cd-card[data-cols='2'] .cd-sub {
  display: block;
  margin-top: var(--g1);
  font-size: var(--fs-2xs);
}
.cd-card[data-cols='2'] .cd-body {
  padding: var(--g1) 0;
}
.cd-card[data-cols='2'] .cd-event {
  gap: var(--g1);
}
.cd-card[data-cols='2'] .cd-val {
  gap: var(--g1);
}
.cd-card[data-cols='2'] .cd-foot-text {
  font-size: var(--fs-2xs);
}
.cd-card[data-cols='2'] .cd-go {
  width: 20px;
  height: 20px;
}
.cd-card[data-cols='2'][data-rows='2'] {
  --cd-num: 68px;
  --cd-today: 48px;
  --cd-unset: 18px;
  --cd-pad: 12px 12px 12px;
}
.cd-card[data-cols='2'][data-rows='3'] {
  --cd-num: 82px;
  --cd-today: 58px;
  --cd-unset: 18px;
  --cd-name: var(--fs-xl);
  --cd-pad: 14px 14px 14px;
}

/* ============================================================
   1 行高（114px）：紧凑横条 —— 只留「顶栏 + 状态/数值」，隐藏底栏提示与副标题，
   否则 114 高里说明文字会压到数字上
   ============================================================ */
.cd-card[data-rows='1'] .cd-foot,
.cd-card[data-rows='1'] .cd-sub,
.cd-card[data-rows='1'] .cd-weeks {
  display: none;
}
.cd-card[data-rows='1'] .cd-body {
  padding: 0;
}
.cd-card[data-rows='1'] .cd-hero {
  gap: var(--gh);
}
.cd-card[data-rows='1'] .cd-plate {
  padding: var(--g1) 0;
}
.cd-card[data-rows='1'] .cd-today {
  font-size: 40px;
  line-height: 1;
}
.cd-card[data-rows='1'] .cd-unset {
  font-size: 16px;
}
/* 6 列 × 1 行：整行横向小条 */
.cd-card[data-cols='6'][data-rows='1'] {
  --cd-num: 56px;
  --cd-unit: 16px;
  --cd-unit-lift: -3px;
  --cd-today: 46px;
  --cd-unset: 18px;
  --cd-cap: var(--fs-sm);
  --cd-cap-ls: 0.06em;
  --cd-ico: 22px;
  --cd-pad: 10px 20px;
  --cd-plate-w: 64px;
  --cd-plate-d: 30px;
  --cd-plate-m: var(--fs-2xs);
  --cd-plate-wk: var(--fs-2xs);
}
/* 4 列 × 1 行：保留小日期牌 */
.cd-card[data-cols='4'][data-rows='1'] {
  --cd-num: 50px;
  --cd-unit: 14px;
  --cd-unit-lift: -2px;
  --cd-today: 40px;
  --cd-unset: 16px;
  --cd-cap: var(--fs-sm);
  --cd-cap-ls: 0.06em;
  --cd-ico: 20px;
  --cd-name: var(--fs-lg);
  --cd-pad: 10px 14px;
  --cd-plate-w: 58px;
  --cd-plate-d: 28px;
  --cd-plate-m: var(--fs-2xs);
  --cd-plate-wk: var(--fs-2xs);
}
/* 3 列 × 1 行：隐藏日期牌，日期回顶栏 */
.cd-card[data-cols='3'][data-rows='1'] {
  --cd-num: 50px;
  --cd-unit: 14px;
  --cd-unit-lift: -2px;
  --cd-today: 40px;
  --cd-unset: 16px;
  --cd-cap: var(--fs-sm);
  --cd-cap-ls: 0.06em;
  --cd-ico: 20px;
  --cd-name: var(--fs-lg);
  --cd-pad: 10px 12px;
}
/* 2 列 × 1 行 */
.cd-card[data-cols='2'][data-rows='1'] {
  --cd-num: 42px;
  --cd-unit: var(--fs-sm);
  --cd-unit-lift: -2px;
  --cd-today: 36px;
  --cd-unset: 15px;
  --cd-cap: var(--fs-2xs);
  --cd-cap-ls: 0.04em;
  --cd-ico: 20px;
  --cd-name: var(--fs-md);
  --cd-pad: 10px 10px;
}

/* ---------- 减少动态效果 ---------- */
@media (prefers-reduced-motion: reduce) {
  .cd-card,
  .cd-go {
    transition: none;
  }
  .cd-card:hover .cd-go {
    transform: none;
  }
}
</style>
