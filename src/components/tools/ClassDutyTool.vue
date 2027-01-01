<template>
  <div class="duty-root">
    <!-- 预览卡片：与主页小组件同一张 DutyCard、同一份状态 -->
    <DutyCard class="dt-preview" :cols="6" :rows="2" />

    <!-- 今日轮换控制 -->
    <section class="card dt-card">
      <div class="dt-head">
        <div class="dt-head-main">
          <p class="eyebrow">今日值日</p>
          <p class="dt-date num">{{ dateText }}</p>
        </div>
        <span class="dt-group num">第 {{ groupNo }} / {{ groupCount }} 组</span>
      </div>

      <p class="dt-desc">
        按考号表排列（非学号表），每天自动前进一组；每组前 2 人擦黑板，其余负责公区。
      </p>
      <p v-if="isLastGroup" class="dt-hint">* 最后一组 {{ members.length }} 人，避免乱号</p>
      <p v-if="skip25Hint" class="dt-hint">* 考号 25 已跳过，下一组直接从 26 开始</p>

      <div class="dt-actions">
        <button type="button" class="btn btn-ghost dt-act" @click="onShift(-1)">
          <Icon name="chevron-left" :size="14" /> 后退一组
        </button>
        <button type="button" class="btn btn-ghost dt-act" @click="onShift(1)">
          前进一组 <Icon name="chevron-right" :size="14" />
        </button>
        <button type="button" class="btn btn-outline dt-act dt-act--reset" @click="resetOpen = true">
          <Icon name="refresh" :size="14" /> 重置轮换
        </button>
      </div>
    </section>

    <!-- 全部轮值小组 -->
    <section class="card dt-card">
      <div class="dt-head">
        <div class="dt-head-main">
          <p class="eyebrow">全部轮值小组</p>
          <p class="dt-sub num">{{ groupCount }} 组 · 共 {{ studentIds.length }} 人</p>
        </div>
        <span class="dt-legend">前 2 人擦黑板</span>
      </div>
      <ol class="dt-list">
        <li v-for="g in groupList" :key="g.no" class="dt-row" :class="{ on: g.no === groupNo }">
          <span class="dt-row-no num">{{ String(g.no).padStart(2, '0') }}</span>
          <span class="dt-row-nums num">
            <span v-for="m in g.members" :key="m.id" class="dt-row-p" :class="{ area: m.role === 'area' }" :title="m.name || ('考号 ' + m.no)">
              {{ m.no }}<i v-if="m.name">{{ m.name }}</i>
            </span>
          </span>
          <span v-if="g.no === groupNo" class="dt-now">今日</span>
        </li>
      </ol>
    </section>

    <!-- 名单与分组设置 -->
    <section class="card dt-card">
      <div class="dt-head">
        <div class="dt-head-main">
          <p class="eyebrow">名单与分组</p>
          <p class="dt-sub">修改后自动保存，轮换组号保持不变</p>
        </div>
      </div>

      <div class="dt-grid">
        <label class="dt-field">
          <span class="dt-label">起始考号</span>
          <input v-model="draft.minId" class="form-input" type="number" min="1" max="999" aria-label="起始考号" @change="applyConfig" />
        </label>
        <label class="dt-field">
          <span class="dt-label">结束考号</span>
          <input v-model="draft.maxId" class="form-input" type="number" min="1" max="999" aria-label="结束考号" @change="applyConfig" />
        </label>
        <label class="dt-field">
          <span class="dt-label">排除考号</span>
          <input v-model="draft.excludeText" class="form-input" type="text" placeholder="如 25 或 25、37" aria-label="排除考号" @change="applyConfig" />
        </label>
        <label class="dt-field">
          <span class="dt-label">每组人数</span>
          <input v-model="draft.groupSize" class="form-input" type="number" min="2" max="12" aria-label="每组人数" @change="applyConfig" />
        </label>
      </div>

      <label class="dt-field dt-field--names">
        <span class="dt-label">姓名（可选，每行一个：考号 姓名）</span>
        <textarea
          v-model="draft.namesText"
          class="form-input dt-names"
          rows="4"
          placeholder="1 张三&#10;2 李四"
          aria-label="考号与姓名对照"
          @change="applyNames"
        ></textarea>
      </label>

      <div class="dt-actions">
        <button type="button" class="btn btn-outline dt-act" @click="restoreDefaults">
          <Icon name="refresh" :size="14" /> 恢复默认名单
        </button>
        <button type="button" class="btn btn-primary dt-act dt-act--home" @click="goHome">
          <Icon name="home" :size="15" /> 前往主页查看小组件
        </button>
      </div>
    </section>

    <div class="dt-tip">
      <Icon name="info" :size="14" color="var(--accent)" />
      <span>按本地日期计算，每天自动换组；轮换记录保存在本机，换组可随时手动校准。</span>
    </div>

    <!-- 重置确认 -->
    <UiDialog :open="resetOpen" title="重置轮换" description="重置后今天从第 1 组重新开始。" @update:open="resetOpen = $event">
      <p class="dt-dialog-text">
        确定要重置轮换吗？下次启动将从第 1 组（{{ firstGroupText }}）重新开始。
      </p>
      <template #actions>
        <UiButton variant="plain" @click="resetOpen = false">保留当前轮换</UiButton>
        <UiButton variant="primary" @click="confirmReset">重置轮换</UiButton>
      </template>
    </UiDialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import Icon from '../Icon.vue'
import DutyCard from '../DutyCard.vue'
import UiDialog from '../ui/UiDialog.vue'
import UiButton from '../ui/UiButton.vue'
import { navigateTo } from '../../services/toolBus.js'
import { useToast } from '../../composables/useToast.js'
import { playClick } from '../../services/sound.js'
import {
  useClassDuty,
  parseNamesText,
  namesToText,
} from '../../composables/useClassDuty.js'

const { toast } = useToast()
const {
  settings,
  studentIds,
  groupCount,
  groupNo,
  members,
  isLastGroup,
  skip25Hint,
  groupList,
  dateText,
  shiftDuty,
  resetDuty,
  updateSettings,
  resetSettings,
} = useClassDuty()

const resetOpen = ref(false)

const firstGroupText = computed(() => {
  const first = groupList.value[0]
  if (!first) return '考号 1 起'
  return first.members.map((m) => m.no).join('、') + ' 号'
})

/* ---------- 名单与分组草稿：失焦 / 回车时生效 ---------- */
const draft = reactive({
  minId: settings.minId,
  maxId: settings.maxId,
  excludeText: settings.exclude.join('、'),
  groupSize: settings.groupSize,
  namesText: namesToText(settings.names),
})

function syncDraft() {
  draft.minId = settings.minId
  draft.maxId = settings.maxId
  draft.excludeText = settings.exclude.join('、')
  draft.groupSize = settings.groupSize
  draft.namesText = namesToText(settings.names)
}

function applyConfig() {
  updateSettings({
    minId: draft.minId,
    maxId: draft.maxId,
    exclude: draft.excludeText,
    groupSize: draft.groupSize,
  })
  syncDraft()
  toast(`已更新名单：共 ${studentIds.value.length} 人，${groupCount.value} 组`, 'success')
}

function applyNames() {
  updateSettings({ names: parseNamesText(draft.namesText) })
  syncDraft()
}

function restoreDefaults() {
  playClick()
  resetSettings()
  syncDraft()
  toast('已恢复默认：考号 1–42（除 25），每组 4 人', 'success')
}

function onShift(delta) {
  playClick()
  shiftDuty(delta)
  toast(`已${delta > 0 ? '前进' : '后退'}一组，今天是第 ${groupNo.value} / ${groupCount.value} 组`, 'success')
}

function confirmReset() {
  playClick()
  resetDuty()
  resetOpen.value = false
  toast('已重置轮换，今天从第 1 组开始', 'success')
}

function goHome() {
  playClick()
  navigateTo('home')
}
</script>

<style scoped>
.duty-root {
  display: flex;
  flex-direction: column;
  gap: var(--g3);
  padding-bottom: var(--g2);
}

.dt-preview {
  height: 240px;
  flex: none;
}

.dt-card {
  padding: var(--g4);
  display: flex;
  flex-direction: column;
  gap: var(--g3);
}

.dt-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--g3);
}
.dt-head-main {
  min-width: 0;
}
.dt-date {
  margin-top: var(--gh);
  font-size: var(--t-title3);
  line-height: var(--lh-title3);
  font-weight: var(--fw-semibold);
  color: var(--text-1);
  font-variant-numeric: tabular-nums;
}
.dt-group {
  flex: none;
  font-size: var(--t-callout);
  line-height: var(--lh-callout);
  font-weight: var(--fw-semibold);
  color: var(--accent-text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dt-sub {
  margin-top: var(--gh);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
}
.dt-legend {
  flex: none;
  font-size: var(--t-micro);
  line-height: var(--lh-micro);
  letter-spacing: 0.06em;
  color: var(--ink-2);
  white-space: nowrap;
  padding-top: var(--g1);
}

.dt-desc {
  font-size: var(--t-subhead);
  line-height: var(--lh-subhead);
  color: var(--text-2);
}
.dt-hint {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
}

/* ---------- 操作按钮 ---------- */
.dt-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--g2);
  align-items: center;
}
.dt-act {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap-icon-sm);
  min-height: var(--ctl-md);
  padding: 0 var(--g3);
  border-radius: var(--r-lg);
  font-size: var(--t-callout);
  font-weight: var(--fw-semibold);
  white-space: nowrap;
}
.dt-act--reset {
  margin-left: auto;
}
.dt-act--home {
  margin-left: auto;
}

/* ---------- 全部小组列表 ---------- */
.dt-list {
  display: flex;
  flex-direction: column;
}
.dt-row {
  display: flex;
  align-items: baseline;
  gap: var(--g3);
  padding: var(--g2) 0;
  border-top: 1px solid var(--rule);
  min-width: 0;
}
.dt-row:first-child {
  border-top: 0;
}
.dt-row-no {
  flex: none;
  width: 20px;
  font-size: var(--t-footnote);
  font-weight: 600;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.dt-row.on .dt-row-no {
  color: var(--accent-text);
}
.dt-row-nums {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--g1) var(--g3);
  font-size: var(--t-callout);
  line-height: var(--lh-callout);
  font-weight: 600;
  color: var(--text-1);
  font-variant-numeric: tabular-nums;
}
.dt-row-p {
  white-space: nowrap;
}
.dt-row-p.area {
  color: var(--text-2);
  font-weight: 500;
}
.dt-row-p i {
  font-style: normal;
  font-weight: 400;
  font-size: var(--t-footnote);
  color: var(--text-3);
  margin-left: 2px;
}
.dt-now {
  flex: none;
  font-size: var(--t-micro);
  line-height: var(--lh-micro);
  letter-spacing: 0.06em;
  font-weight: 600;
  color: var(--on-accent);
  background: var(--accent);
  border-radius: var(--r-sm);
  padding: 2px 6px;
}
.dt-row.on {
  background: color-mix(in oklch, var(--accent) 6%, transparent);
  border-radius: var(--r-sm);
  padding-inline: var(--g2);
  margin-inline: calc(var(--g2) * -1);
}

/* ---------- 名单设置 ---------- */
.dt-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--g3);
}
.dt-field {
  display: flex;
  flex-direction: column;
  gap: var(--g1);
  min-width: 0;
}
.dt-label {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  color: var(--text-3);
}
.dt-names {
  min-height: 96px;
  resize: vertical;
  font-size: var(--t-subhead);
  line-height: 1.6;
}

.dt-tip {
  display: flex;
  align-items: flex-start;
  gap: var(--g2);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
  padding: 0 var(--g1);
}
.dt-tip :deep(.icon-bi) {
  flex: none;
  margin-top: var(--gh);
}

.dt-dialog-text {
  font-size: var(--t-subhead);
  line-height: var(--lh-subhead);
  color: var(--text-2);
}
</style>
