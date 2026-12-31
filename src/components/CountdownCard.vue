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

  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: var(--cd-pad);
  border-radius: 26px;
  overflow: hidden;
  color: #fff;
  font-family: var(--font-sans);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.28),
    0 16px 36px rgba(8, 30, 90, 0.26);

  /* 默认（future）：深海蓝玻璃 */
  --cd-a: rgba(125, 211, 255, 0.56);
  --cd-b: rgba(29, 78, 216, 0.55);
  --cd-base: linear-gradient(135deg, #0b1b3f 0%, #123a86 48%, #1d63d8 100%);
  background:
    radial-gradient(110% 150% at 100% -8%, var(--cd-a) 0%, rgba(255, 255, 255, 0) 56%),
    radial-gradient(90% 130% at -8% 108%, var(--cd-b) 0%, rgba(255, 255, 255, 0) 58%),
    var(--cd-base);
  transition:
    transform var(--dur-3) var(--ease-apple),
    box-shadow var(--dur-3) var(--ease-apple);
}

/* ---------- 模式配色 ---------- */
.cd-card.mode-today {
  --cd-a: rgba(255, 214, 130, 0.55);
  --cd-b: rgba(244, 114, 182, 0.45);
  --cd-base: linear-gradient(135deg, #5c1a0b 0%, #b3320c 48%, #f97316 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.3),
    0 16px 36px rgba(120, 40, 8, 0.26);
}
.cd-card.mode-past {
  --cd-a: rgba(148, 163, 184, 0.36);
  --cd-b: rgba(51, 65, 85, 0.5);
  --cd-base: linear-gradient(135deg, #141b29 0%, #273349 55%, #3a4a66 100%);
}
.cd-card.mode-unset {
  --cd-a: rgba(147, 197, 253, 0.34);
  --cd-b: rgba(59, 130, 246, 0.34);
  --cd-base: linear-gradient(135deg, #172033 0%, #28395a 55%, #3c5384 100%);
}

/* ---------- 装饰层 ---------- */
.cd-deco {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}
.cd-orb {
  position: absolute;
  right: -58px;
  top: -96px;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0) 68%);
}
.cd-ripple {
  position: absolute;
  right: -86px;
  top: -132px;
  width: 380px;
  height: 380px;
  border-radius: 50%;
  background: repeating-radial-gradient(
    circle,
    rgba(255, 255, 255, 0.1) 0 1px,
    rgba(255, 255, 255, 0) 1px 36px
  );
  -webkit-mask-image: radial-gradient(circle, transparent 0 22px, #000 64px 180px, transparent 250px);
  mask-image: radial-gradient(circle, transparent 0 22px, #000 64px 180px, transparent 250px);
  opacity: 0.85;
}

/* ---------- 顶栏 ---------- */
.cd-top {
  position: relative;
  z-index: 1;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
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
  border-radius: 9px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.27), rgba(255, 255, 255, 0.11));
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.32),
    0 4px 10px rgba(0, 0, 0, 0.12);
}
.cd-name {
  font-size: var(--cd-name);
  font-weight: 600;
  letter-spacing: 0.01em;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cd-date {
  display: none;
  flex: none;
  font-size: var(--fs-md);
  font-weight: 500;
  color: rgba(255, 255, 255, 0.78);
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
  gap: 16px;
  min-height: 0;
  padding: 6px 0 4px;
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
  color: rgba(255, 255, 255, 0.74);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cd-val {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.cd-num {
  font-size: var(--cd-num);
  font-weight: 800;
  line-height: 0.88;
  letter-spacing: -0.045em;
  font-variant-numeric: tabular-nums;
  background: linear-gradient(180deg, #ffffff 18%, rgba(255, 255, 255, 0.82) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  filter: drop-shadow(0 2px 6px rgba(4, 18, 54, 0.22));
}
.cd-unit {
  font-size: var(--cd-unit);
  font-weight: 700;
  letter-spacing: 0.02em;
  color: rgba(255, 255, 255, 0.9);
  transform: translateY(var(--cd-unit-lift));
}
.cd-weeks {
  display: none;
  align-self: flex-start;
  margin-top: 10px;
  padding: 4px 11px;
  border-radius: 999px;
  font-size: var(--fs-md);
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.92);
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
  white-space: nowrap;
}
.cd-card[data-rows='2'] .cd-weeks,
.cd-card[data-rows='3'] .cd-weeks {
  display: inline-flex;
  align-items: center;
}
.cd-sub {
  display: none;
  margin-top: 6px;
  font-size: var(--fs-sm);
  font-weight: 500;
  letter-spacing: 0;
  color: rgba(255, 255, 255, 0.74);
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
  background: linear-gradient(180deg, #ffffff 18%, rgba(255, 255, 255, 0.78) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  filter: drop-shadow(0 2px 6px rgba(40, 15, 0, 0.24));
}
.cd-unset {
  font-size: var(--cd-unset);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.01em;
  color: rgba(255, 255, 255, 0.96);
}

/* 目标日期牌：类似撕页日历的玻璃小牌，承载 年/月、日、星期 */
.cd-plate {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: var(--cd-plate-w);
  padding: 10px 6px 8px;
  border-radius: 20px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.23) 0%, rgba(255, 255, 255, 0.08) 100%);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 12px 24px rgba(0, 0, 0, 0.16);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  backdrop-filter: blur(14px) saturate(1.2);
}
.cd-plate-m {
  font-size: var(--cd-plate-m);
  font-weight: 600;
  letter-spacing: 0.03em;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.8);
  white-space: nowrap;
}
.cd-plate-d {
  font-size: var(--cd-plate-d);
  font-weight: 800;
  line-height: 1.04;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  margin: var(--gh) 0;
}
.cd-plate-w {
  font-size: var(--cd-plate-wk);
  font-weight: 600;
  line-height: 1.3;
  color: rgba(255, 255, 255, 0.84);
}

/* ---------- 底栏 ---------- */
.cd-foot {
  position: relative;
  z-index: 1;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cd-foot-text {
  font-size: var(--fs-md);
  color: rgba(255, 255, 255, 0.7);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cd-go {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.94);
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.14);
  transition:
    transform var(--dur-3) var(--ease-apple),
    background var(--dur-2) var(--ease-apple);
}
.cd-card:hover .cd-go {
  transform: translateX(2px);
  background: rgba(255, 255, 255, 0.26);
}

/* ============================================================
   尺寸适配：6 列网格下的 2 / 3 / 4 / 6 列 × 1 / 2 / 3 行
   列宽（设计稿）：2 列 171 · 3 列 263 · 4 列 356 · 6 列 540
   数字宽度按最多 3 位数预留（.len-3 时再降一档）
   ============================================================ */

/* ---- 行高放大：2 行（6 列整行基准） ---- */
.cd-card[data-rows='2'] {
  --cd-num: 148px;
  --cd-unit: 26px;
  --cd-unit-lift: -5px;
  --cd-today: 104px;
  --cd-unset: 34px;
  --cd-pad: 22px 26px 20px;
  --cd-cap: var(--fs-xl);
  --cd-plate-w: 138px;
  --cd-plate-d: 64px;
  --cd-plate-m: var(--fs-sm);
  --cd-plate-wk: var(--fs-md);
}
.cd-card[data-rows='2'] .cd-body {
  padding: 14px 0 12px;
}
.cd-card[data-rows='2'] .cd-plate {
  padding: 16px 6px 14px;
  border-radius: 24px;
}
/* ---- 行高放大：3 行（6 列整行基准） ---- */
.cd-card[data-rows='3'] {
  --cd-num: 196px;
  --cd-unit: 32px;
  --cd-unit-lift: -7px;
  --cd-today: 144px;
  --cd-unset: 40px;
  --cd-pad: 26px 30px 22px;
  --cd-cap: var(--fs-2xl);
  --cd-name: var(--fs-3xl);
  --cd-plate-w: 184px;
  --cd-plate-d: 88px;
  --cd-plate-m: var(--fs-md);
  --cd-plate-wk: var(--fs-lg);
}
.cd-card[data-rows='3'] .cd-body {
  padding: 18px 0 16px;
}
.cd-card[data-rows='3'] .cd-plate {
  padding: 22px 8px 18px;
  border-radius: 28px;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    0 18px 36px rgba(0, 0, 0, 0.18);
}
/* 3 位数：整行 3 行高时数字降一档，避免顶到日期牌 */
.cd-card[data-rows='3'].len-3 {
  --cd-num: 132px;
}

/* ---- 4 列（356）：保留日期牌的紧凑版 ---- */
.cd-card[data-cols='4'] {
  --cd-num: 78px;
  --cd-unit: 16px;
  --cd-today: 56px;
  --cd-unset: 22px;
  --cd-name: var(--fs-xl);
  --cd-ico: 26px;
  --cd-pad: 16px 18px 14px;
  --cd-plate-w: 86px;
  --cd-plate-d: 38px;
}
.cd-card[data-cols='4'][data-rows='2'] {
  --cd-num: 126px;
  --cd-unit: 22px;
  --cd-unit-lift: -4px;
  --cd-today: 88px;
  --cd-unset: 28px;
  --cd-pad: 18px 20px 16px;
  --cd-plate-w: 108px;
  --cd-plate-d: 52px;
}
.cd-card[data-cols='4'][data-rows='3'] {
  --cd-num: 120px;
  --cd-unit: 24px;
  --cd-unit-lift: -5px;
  --cd-today: 96px;
  --cd-unset: 28px;
  --cd-pad: 22px 22px 18px;
  --cd-name: var(--fs-2xl);
  --cd-plate-w: 100px;
  --cd-plate-d: 56px;
}
.cd-card[data-cols='4'].len-3[data-rows='2'] {
  --cd-num: 86px;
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
  --cd-pad: 14px 14px 12px;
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
  --cd-num: 104px;
  --cd-unit: 20px;
  --cd-today: 64px;
  --cd-unset: 22px;
  --cd-pad: 16px 16px 14px;
}
.cd-card[data-cols='3'][data-rows='3'] {
  --cd-num: 140px;
  --cd-unit: 24px;
  --cd-today: 84px;
  --cd-unset: 24px;
  --cd-pad: 20px 18px 16px;
}
.cd-card[data-cols='3'].len-3[data-rows='3'] {
  --cd-num: 92px;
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
  --cd-pad: 12px 12px 10px;
}
.cd-card[data-cols='2'] .cd-plate,
.cd-card[data-cols='2'] .cd-date {
  display: none;
}
.cd-card[data-cols='2'] .cd-sub {
  display: block;
  margin-top: 4px;
  font-size: var(--fs-2xs);
}
.cd-card[data-cols='2'] .cd-body {
  padding: 6px 0 4px;
}
.cd-card[data-cols='2'] .cd-event {
  gap: 6px;
}
.cd-card[data-cols='2'] .cd-val {
  gap: 4px;
}
.cd-card[data-cols='2'] .cd-foot-text {
  font-size: var(--fs-2xs);
}
.cd-card[data-cols='2'] .cd-go {
  width: 20px;
  height: 20px;
}
.cd-card[data-cols='2'][data-rows='2'] {
  --cd-num: 62px;
  --cd-today: 46px;
  --cd-unset: 18px;
  --cd-pad: 14px 12px 12px;
}
.cd-card[data-cols='2'][data-rows='3'] {
  --cd-num: 70px;
  --cd-today: 54px;
  --cd-unset: 18px;
  --cd-name: var(--fs-xl);
  --cd-pad: 16px 14px 14px;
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
