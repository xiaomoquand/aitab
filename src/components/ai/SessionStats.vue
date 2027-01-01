<template>
  <div class="ss-root">
    <UiPopover :open="open" side="top" align="center" overlay-id="ai-stats" @update:open="(v) => emit('update:open', v)">
      <template #trigger>
        <button
          type="button"
          class="ss-bar"
          :class="{ open, generating: stats.generating }"
          title="会话数据详情（点击查看明细）"
        >
          <span class="ss-row">
            <span class="ss-item">
              <Icon name="chat-dots-fill" :size="11" class="ss-ico" />
              <span class="ss-k">会话规模</span>
              <span class="ss-v">{{ stats.rounds }} 轮 {{ stats.steps }} 步</span>
            </span>
            <span class="ss-item">
              <Icon name="pie-chart-fill" :size="11" class="ss-ico" />
              <span class="ss-k">上下文容量</span>
              <span v-if="ctx.local" class="ss-v">本地模式</span>
              <span v-else class="ss-v">
                {{ fmtTokens(ctx.tokens) }} / {{ fmtTokens(ctx.window) }}
                <em class="ss-pct" :class="pctTone">{{ pctText }}</em>
              </span>
            </span>
            <span class="ss-item">
              <Icon name="lightning-charge-fill" :size="11" class="ss-ico" />
              <span class="ss-k">平均 TPS</span>
              <span class="ss-v">{{ tpsText }}</span>
            </span>
          </span>
          <span class="ss-row">
            <span class="ss-item">
              <Icon name="database-fill-check" :size="11" class="ss-ico" />
              <span class="ss-k">缓存命中</span>
              <span class="ss-v" :class="{ 'is-ok': cacheGood }">{{ cacheText }}</span>
            </span>
            <span class="ss-item">
              <Icon name="clock-fill" :size="11" class="ss-ico" />
              <span class="ss-k">模型累计</span>
              <span class="ss-v">{{ totalText }}</span>
            </span>
          </span>
        </button>
      </template>

      <div class="ss-pop">
        <div class="ss-pop-head">
          <span class="ss-pop-title">会话数据详情</span>
          <span class="ss-pop-model" :title="modelLabel">{{ modelLabel }}</span>
        </div>

        <div class="ss-detail">
          <div class="ss-drow">
            <div class="ss-dtop">
              <span class="ss-dk">会话规模</span>
              <span class="ss-dv">{{ stats.rounds }} 轮 · {{ stats.steps }} 步</span>
            </div>
            <p class="ss-note">轮 = 提问次数；步 = 回复 {{ stats.replies }} 条 + 工具调用 {{ stats.toolCalls }} 次</p>
          </div>

          <div class="ss-drow">
            <div class="ss-dtop">
              <span class="ss-dk">上下文容量</span>
              <span class="ss-dv">
                <template v-if="ctx.local">本地模式</template>
                <template v-else>
                  {{ fmtTokens(ctx.tokens) }} / {{ fmtTokens(ctx.window) }}
                  <em class="ss-pct" :class="pctTone">{{ pctText }}</em>
                </template>
              </span>
            </div>
            <div v-if="!ctx.local" class="ss-meter" role="presentation">
              <i :class="pctTone" :style="{ width: meterPct }" />
            </div>
            <p class="ss-note">{{ contextNote }}</p>
          </div>

          <div class="ss-drow">
            <div class="ss-dtop">
              <span class="ss-dk">平均 TPS</span>
              <span class="ss-dv">{{ tpsText }}</span>
            </div>
            <p class="ss-note">{{ tpsNote }}</p>
          </div>

          <div class="ss-drow">
            <div class="ss-dtop">
              <span class="ss-dk">缓存命中</span>
              <span class="ss-dv" :class="{ 'is-ok': cacheGood }">{{ cacheText }}</span>
            </div>
            <p class="ss-note">{{ cacheNote }}</p>
          </div>

          <div class="ss-drow">
            <div class="ss-dtop">
              <span class="ss-dk">模型累计</span>
              <span class="ss-dv">{{ totalText }}</span>
            </div>
            <p class="ss-note">{{ timeNote }}</p>
          </div>
        </div>

        <p class="ss-foot">{{ footNote }}</p>
      </div>
    </UiPopover>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Icon from '../Icon.vue'
import UiPopover from '../ui/UiPopover.vue'
import { formatTokenCount, formatTps, formatDurationMs } from '../../services/usage.js'

const props = defineProps({
  stats: { type: Object, required: true },
  open: { type: Boolean, default: false },
})
const emit = defineEmits(['update:open'])

const ctx = computed(() => props.stats.context || {})
const fmtTokens = formatTokenCount
const fmtDuration = formatDurationMs

const pctText = computed(() => {
  const p = Number(ctx.value.pct) || 0
  if (p <= 0) return '(0%)'
  if (p >= 10) return `(${Math.round(p)}%)`
  return `(${p.toFixed(1)}%)`
})
const pctTone = computed(() => {
  const p = Number(ctx.value.pct) || 0
  if (p >= 90) return 'is-danger'
  if (p >= 70) return 'is-warn'
  return 'is-ok'
})
const meterPct = computed(() => `${Math.min(100, Math.max(0, Number(ctx.value.pct) || 0))}%`)

const tpsText = computed(() => (props.stats.avgTps > 0 ? `${formatTps(props.stats.avgTps)} t/s` : '—'))
const cacheText = computed(() => (props.stats.cacheHit == null ? '—' : `${Math.round(props.stats.cacheHit * 100)}%`))
const cacheGood = computed(() => props.stats.cacheHit != null && props.stats.cacheHit >= 0.5)
const totalText = computed(() => formatDurationMs(props.stats.totalMs))
const modelLabel = computed(() => {
  if (ctx.value.local) return '本地智能引擎'
  return props.stats.modelId || '—'
})

const contextNote = computed(() => {
  if (ctx.value.local) return '本地智能模式不调用大模型，不占用上下文窗口。'
  const src = ctx.value.windowSource
  const winNote = src === 'upstream' ? '窗口大小来自上游声明' : src === 'preset' ? '窗口大小取自模型公开规格' : '上游未声明窗口，按 128k 估算'
  const estNote = ctx.value.estimated ? '；当前占用按字符估算' : '；当前占用取自上游 usage'
  return `含系统提示词与最近 20 条消息；${winNote}${estNote}。`
})

const tpsNote = computed(() => {
  if (!(props.stats.avgTps > 0)) return '还没有可统计的生成记录。'
  const src = props.stats.estimated ? '（输出 token 为估算）' : ''
  return `输出 ${formatTokenCount(props.stats.completionTokens)} tokens · 生成用时 ${formatDurationMs(props.stats.finishedMs)}${src}。`
})

const cacheNote = computed(() => {
  if (props.stats.cacheHit != null) {
    return `缓存命中 ${formatTokenCount(props.stats.cachedTokens)} / 提示 ${formatTokenCount(props.stats.promptTokens)} tokens。`
  }
  if (ctx.value.local) return '本地智能模式不经过模型接口，无缓存统计。'
  return '上游未返回缓存字段（usage.prompt_tokens_details.cached_tokens）。'
})

const timeNote = computed(() => {
  const n = props.stats.genCount || 0
  if (!n) return '尚未产生生成记录。'
  const avg = formatDurationMs((props.stats.finishedMs || 0) / n)
  return `共 ${n} 次生成 · 平均每次 ${avg}。`
})

const footNote = computed(() => {
  if (ctx.value.local && !props.stats.hasUsage) return '数据来源：本地估算（当前为本地智能模式）'
  if (props.stats.hasUsage) return props.stats.estimated ? '数据来源：上游 usage（部分为估算）' : '数据来源：上游 usage（精确）'
  return '数据来源：本地估算（上游未返回 usage）'
})
</script>

<style scoped>
.ss-root {
  display: flex;
  justify-content: center;
  margin-top: var(--g2);
}

/* 统计条：纸面胶囊 + 发丝线，两行居中排布（内容列 536px 放不下 5 项单行） */
.ss-bar {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gh);
  max-width: 100%;
  padding: var(--g1) var(--g3);
  border-radius: var(--r-2xl);
  background: var(--paper-2);
  border: 1px solid var(--rule);
  color: var(--ink-2);
  font-family: var(--font-sans, system-ui);
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  font-variant-numeric: tabular-nums;
  transition: background var(--dur-1) var(--ease-out-quart), border-color var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .ss-bar:hover {
    background: var(--paper-3);
    border-color: var(--rule-strong);
  }
}
.ss-bar.open {
  background: var(--paper-3);
  border-color: var(--rule-strong);
}
.ss-row {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  row-gap: var(--gh);
}
.ss-item {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
}
.ss-item + .ss-item::before {
  content: '';
  flex: none;
  width: 1px;
  height: 9px;
  margin: 0 var(--g2);
  background: var(--rule);
}
.ss-ico {
  margin-right: var(--gap-icon-sm);
  color: var(--ink-3);
}
.ss-k {
  margin-right: var(--g1);
  color: var(--ink-3);
  font-weight: var(--fw-medium);
}
.ss-v {
  color: var(--ink);
  font-weight: var(--fw-semibold);
}
.ss-pct {
  font-style: normal;
  font-weight: var(--fw-semibold);
}
.is-ok {
  color: var(--green-text);
}
.is-warn {
  color: var(--orange-text);
}
.is-danger {
  color: var(--accent-text);
}
.ss-bar.generating .ss-row:last-child .ss-item:last-child .ss-v {
  color: var(--accent-text);
}

/* ---------- 详情浮层 ---------- */
.ss-pop {
  width: 320px;
  max-width: calc(100vw - 48px);
  padding: var(--g2) var(--g2) var(--g2);
  font-family: var(--font-sans, system-ui);
  font-variant-numeric: tabular-nums;
}
.ss-pop-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--g2);
  padding: 0 var(--gh) var(--g2);
  border-bottom: 1px solid var(--line);
}
.ss-pop-title {
  font-size: var(--t-subhead);
  line-height: var(--lh-subhead);
  font-weight: var(--fw-bold);
  color: var(--ink);
}
.ss-pop-model {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  color: var(--ink-3);
}
.ss-detail {
  display: flex;
  flex-direction: column;
}
.ss-drow {
  padding: var(--g2) var(--gh);
  border-bottom: 1px solid var(--line);
}
.ss-drow:last-child {
  border-bottom: none;
}
.ss-dtop {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--g2);
}
.ss-dk {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--ink-2);
  font-weight: var(--fw-medium);
}
.ss-dv {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-bold);
  color: var(--ink);
}
.ss-meter {
  height: 4px;
  margin-top: var(--g1);
  border-radius: var(--r-pill);
  background: var(--paper-3);
  overflow: hidden;
}
.ss-meter i {
  display: block;
  height: 100%;
  border-radius: var(--r-pill);
  background: currentColor;
  transition: width var(--dur-3) var(--ease-out-quart);
}
.ss-note {
  margin: var(--gh) 0 0;
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  color: var(--ink-3);
}
.ss-foot {
  margin: 0;
  padding: var(--g2) var(--gh) 0;
  border-top: 1px solid var(--line);
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  color: var(--ink-3);
}
</style>
